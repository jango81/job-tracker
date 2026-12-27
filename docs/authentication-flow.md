# Authentication flow

Last updated: 2026-12-28

A short summary of how a client signs in and stays signed in. It does not repeat the reference: token claims, cookie flags, rate limits, error cases and the full sequence diagram are in [apps/api/docs/authentication.md](../apps/api/docs/authentication.md), and the error responses are in [apps/api/docs/errors.md](../apps/api/docs/errors.md).

Entry points:

- `apps/api/src/auth/auth.controller.ts` (`AuthController`): `/api/v1/auth/register`, `login`, `refresh`, `logout`, `me`
- `apps/api/src/auth/auth.service.ts` (`AuthService`)
- `apps/api/src/auth/guards/jwt-auth.guard.ts` (`JwtAuthGuard`, a global guard)
- `apps/api/src/throttling/app-throttler.guard.ts` (`AppThrottlerGuard`, a global guard backed by Redis)

## Architecture

```text
 Client                                   API
 ------                                   ---
 Authorization: Bearer <access JWT> --->  AppThrottlerGuard (Redis, per IP)
 Cookie: refresh_token (auth paths) -->   JwtAuthGuard (skipped for @Public())
                                          Controller -> Service -> PostgreSQL
                                                         (users, sessions)
```

## Two tokens

| Token         | Form                                       | Lives in                                                        | Lifetime                                                      |
| ------------- | ------------------------------------------ | --------------------------------------------------------------- | ------------------------------------------------------------- |
| Access token  | Signed JWT (`sub` = user, `sid` = session) | Client memory, sent as `Authorization: Bearer`                  | `JWT_ACCESS_TTL_SECONDS`, default 15 minutes                  |
| Refresh token | Random opaque string, not a JWT            | `HttpOnly; Secure; SameSite=Strict` cookie, path `/api/v1/auth` | Session lifetime `REFRESH_TOKEN_TTL_SECONDS`, default 30 days |

The server stores only the SHA-256 hash of the refresh token, in the `sessions` table (see [the data model](./data-model.md)). The access token is checked without a database query.

## Flow

1. **Register or log in.** The API creates a session row and returns an access token in the body and the refresh token in the cookie. Register answers `409` for a taken email; login answers the same `401` for an unknown email and a wrong password.
2. **Call the API.** The client sends the access token. `JwtAuthGuard` protects every route by default; only routes marked `@Public()` skip it. Handlers take the user id from the token (`@CurrentUser()`), never from the request, which is the basis of the per-user ownership checks.
3. **Refresh.** When the access token expires, the client calls `POST /api/v1/auth/refresh`. The refresh token is rotated: a conditional `UPDATE` replaces its hash, and the old token stops working at once. The session's absolute expiry does not move. Clients must run one refresh at a time (single-flight), because two parallel refreshes race and one gets `401`.
4. **Log out.** `POST /api/v1/auth/logout` needs only the cookie, deletes that session, also when a refresh rotated the token once since the client got it (the server keeps the hash of the previous token; see [Known limits](#known-limits) for two rotations), and always clears the cookie (`204`). The access token stays valid until it expires, so the client discards it.

Login, register, refresh and logout have their own strict rate limits per client IP; every other route allows 100 requests per minute.

## Web client

How `apps/web` keeps the session. Entry points:

- `apps/web/src/shared/api/token-store.ts`: access token, session epoch, session subject, logout gate
- `apps/web/src/shared/api/client.ts` (`api`) and `apps/web/src/shared/api/auth-refresh.ts` (`createAuthRefresh`): bearer header, 401 refresh and retry
- `apps/web/src/entities/session` (`useMe`, `startSession`, `endSession`, `watchSessionChangesElsewhere`): the session query and session changes across tabs
- `apps/web/src/features/auth` (`useAuthenticate`, `useLogout` behind `SignOutButton`): sign in, sign up, sign out
- `apps/web/src/shared/server-wake` (`waitForServer`, `ServerWakeNotice`): optional wait for a sleeping API, off by default
- `apps/web/src/app/router` (`components/RootLayout`, `components/RequireSession`, `components/RedirectIfSignedIn`, `return-path.ts`): loader and route guards

```text
 Page / hook                 entities/session, features/auth        shared/api
 -----------                 -------------------------------        ----------
 RootLayout  --- useMe ----> loadSession: refresh? + GET /auth/me -> api (axios)
 RequireSession                                                       request: Bearer (API base only), epoch
 RedirectIfSignedIn          useAuthenticate / useLogout -----------> response: 1. ended epoch? refuse
                                                                                2. 401 -> refresh + one retry
 onSessionExpired <-------------------------------------------------            3. Problem Details mapper
   -> endSession                                                                4. scrub secrets
 watchSessionChangesElsewhere <--- BroadcastChannel 'job-tracker:session' <--- other tabs
```

### Request timeouts

- `api` uses axios's `fetch` adapter with `timeout: DEFAULT_REQUEST_TIMEOUT_MS` (15 s). The adapter runs the timeout on its own timer and sends `credentials: 'same-origin'`, so the refresh cookie goes along.
- A timed-out request fails with an `AxiosError` (`ETIMEDOUT`) and no response, so `isNetworkFailure` is true and the user sees the generic connection error. A timed-out refresh is handled as a transient failure and starts the 5 s cooldown, but see "Refresh timeout after rotation" in the known limits.
- The fetch adapter keeps the `Request` it sent (with the `Authorization` header) on `error.request` and `error.response.request`; the secret scrub removes both.
- With the cold-start flag on, a wait for the API can come before a refresh or a sign-in. It has its own limits (10 s per poll, 90 s in total) and does not count towards the 15 s; see [Waiting for a sleeping API](#waiting-for-a-sleeping-api).
- The best-effort logout after a failed account load waits only `BEST_EFFORT_LOGOUT_TIMEOUT_MS` (3 s), so the sign-in form is not held busy. The sign-out button uses the default timeout.
- Tests run on jsdom with Node's `fetch`; `test/setup.ts` resolves relative request URLs against the page, as a browser does.

### Token storage

- The access token lives only in a module variable in `shared/api/token-store.ts`. It is never written to `localStorage`, `sessionStorage` or a cookie, so a page reload starts without it.
- The refresh token is the `HttpOnly` cookie with `Path=/api/v1/auth`; the web code never reads it.
- The request interceptor in `client.ts` adds `Authorization: Bearer` only when `isApiRequest` (`shared/api/api-base.ts`) is true: the base URL is `/api/v1` and the URL is not absolute or protocol-relative. The instance also sets `allowAbsoluteUrls: false`.

### Session bootstrap

`useMe` (`entities/session/api/use-me.ts`) runs one query (`['me']`, never stale, no automatic retry) through `loadSession` (`session.requests.ts`): if no access token is in memory it refreshes first, then calls `GET /auth/me`. With the cold-start flag on, it waits for the API before that refresh, so `pending` can last up to 90 s longer; a failed wait is an "any other failure" below, and "Try again" waits again.

| Result                          | `SessionState`                                                        |
| ------------------------------- | --------------------------------------------------------------------- |
| Loading                         | `pending`: `RootLayout` shows one full-page loader                    |
| Account loaded                  | `authenticated` with the user                                         |
| `401` from the refresh or `/me` | `anonymous` (with `signedOut` set when the session ended by sign-out) |
| Any other failure               | `error` with `retry` ("Try again") and `retryAt` after a rate limit   |

### Waiting for a sleeping API

The API host (Render's free tier) sleeps after 15 minutes without requests and needs about a minute to wake up, but a request times out after 15 s. A longer refresh timeout is not the answer: if the page is reloaded while a refresh is held, the server may still rotate the cookie without the browser getting the new one, and the user is signed out. So the client first waits until the API is awake, with requests that change nothing.

`waitForServer(signal?)` in `apps/web/src/shared/server-wake/` polls the public `GET /api/v1/health/live`, which touches neither PostgreSQL nor Redis. It runs in two places:

- `loadSession`, before the refresh, only when no access token is in memory
- `useAuthenticate`, before login and register

| Outcome                                                                              | What happens                                                                      |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| `200` with `{ "status": "ok" }`                                                      | The wait ends and the refresh or sign-in is sent                                  |
| Any other answer (`502`, `503`, `504`, or the HTML page of a host that is waking up) | Next poll after 3 s                                                               |
| No answer to a poll within 10 s                                                      | The poll is aborted; next poll after 3 s                                          |
| Network failure                                                                      | The wait fails at once with that error                                            |
| 90 s in total                                                                        | The wait fails with `ServerWaitTimeoutError`                                      |
| The caller aborts `signal`                                                           | The wait stops at once with the abort reason (only `loadSession` passes a signal) |

- A failed wait sends neither the refresh nor the credentials. On page load the session state becomes `error`; the sign-in form shows its generic connection message.
- The wait runs before the [cross-tab refresh lock](#cross-tab-refresh-lock) is taken, so a waiting tab never blocks the others.
- After 3 s of waiting, `ServerWakeNotice` explains the delay; see [the UI kit](./web-ui-kit.md#serverwakenotice).

**Build flag.** The wait is on only when the web app is built with `VITE_API_COLD_START=true` (exactly `true`). It is off by default: no request, no notice, and the build drops the polling and notice code. Only an unused schema and an empty function remain in the bundle.

**Token lifetime limit.** Keep `JWT_ACCESS_TTL_SECONDS` at 900 or less. The API accepts 60 to 3600, so nothing enforces this. The wait does not cover bearer requests from a tab that is already signed in: the host can hold such a request while it wakes up and pass it to the API after the browser gave up on it. After 15 idle minutes every access token has expired, so the late request gets `401` instead of running a change the user believes has failed.

- 900 is the boundary, with no margin; a lower value is safer.
- This holds only for sleep after idling. After a deploy, crash or restart a token can still be valid while the API starts, so a held request can run late. The lifetime cannot prevent that.
- The limit is not what protects the refresh. In an open tab a refresh follows a `401` the API has just returned or a finished `waitForServer`, so the API is awake whatever the lifetime.
- `POST /auth/logout` is an exception: it needs only the cookie, so a late sign-out still ends the server session, although the tab reported a failure.

**How to remove it:**

1. Delete `apps/web/src/shared/server-wake/` (its tests and the flag's type are inside).
2. Remove the import and the `waitForServer` call from `entities/session/api/session.requests.ts` and `features/auth/model/useAuthenticate.ts`.
3. Remove the import and `<ServerWakeNotice />` from `app/router/components/RootLayout.tsx`.
4. Delete the tests next to them: `session.requests.server-wake.test.ts` (it covers only `loadSession` with the flag off and on), `useAuthenticate.server-wake.test.tsx` and `RootLayout.server-wake.test.tsx`.

### 401 handling

`handleUnauthorized` in `auth-refresh.ts` runs as the second response interceptor:

1. Only a `401` of a non-cancelled API request that was not retried yet triggers it. The credential endpoints (`/auth/login`, `/auth/register`, `/auth/refresh`, `/auth/logout`) are never refreshed or retried; `GET /auth/me` is a normal protected request.
2. If another request already stored a newer token, the request is retried with it. Otherwise `refreshAccessToken` runs: one shared (single-flight) `POST /auth/refresh` per session epoch, then exactly one retry (`authRetried`).
3. A refused refresh (`401`) clears the token and calls `notifySessionExpired`; `RootLayout` listens with `onSessionExpired` and calls `endSession`. The caller gets its original `401`.
4. Any other refresh failure starts a cooldown in which refreshes fail at once with the same error, without a request. A `429` (with a Problem Details body or plain text) is a rate limit and waits for `retryAfterSeconds` or the `Retry-After` header, capped at 60 s; other failures wait 5 s.
5. "Try again" on the session error screen calls `clearTransientCooldown`, which skips a transient cooldown but never a rate limit; the button stays disabled with a countdown until `retryAt`.

### Cross-tab refresh lock

Single-flight works within one tab only. The refresh cookie is shared by every tab and rotates on each refresh, so two tabs that send it at once race, and the server refuses the losing tab. `requestNewAccessToken` therefore sends `POST /auth/refresh` inside the exclusive Web Lock `job-tracker:auth-refresh` (`withCrossTabLock` in `shared/api/cross-tab-lock.ts`). A tab that waited sends the cookie the other tab just got, because the browser reads the cookie when the request is sent.

- After it gets the lock, the refresh checks again that its epoch is current and no logout is running. If either check fails, it rejects with `SessionEndedError`: no request is sent and no cooldown starts.
- `POST /auth/logout` takes the same lock (`withLogoutLock` in `useLogout`). The logout gate covers one tab only; the lock stops other tabs from rotating the cookie while the logout runs, so the logout always sends the newest cookie. A tab that refreshes after it sends no cookie, gets `401` and ends its session. Once it holds the lock, the logout checks that the gate is still raised: if the session ended meanwhile (another tab signed in as someone else), the cookie may belong to another user, so nothing is sent and it rejects with `SessionEndedError`.
- `POST /auth/login` and `POST /auth/register` take the same lock (`withRefreshLock` in `features/auth/api`): their answer replaces the refresh cookie, which must not happen while another tab's refresh or logout is on its way with the cookie it read.
- Without `navigator.locks` (an old browser, a non-secure context, jsdom), or when the lock manager refuses the request before running it, the refresh is sent without a lock and `cross-tab lock unavailable, running without it` is logged as a warning. An aborted lock wait (`AbortError`) is rethrown and sends nothing. A failure of the refresh itself is never sent a second time.
- The lock is held until the request settles, which the request timeout caps at 15 s. A refresh waiting for the lock has no timeout of its own: each holder in front of it is capped.

### Session changes across tabs

The refresh cookie is shared by every tab, but the access token, the session epoch and the cached data are per tab. Two mechanisms keep a tab from showing one user's data with another user's token.

**Refresh guard (always on).** Each token session remembers its user, the session subject: the `sub` claim of its access token (`tokenSubject` in `shared/api/token-subject.ts`; the API puts the user id there). A sign-in sets it in `startTokenSession`; a session restored on page load adopts it from its first refresh. A refreshed token for anyone else is not stored: the token is dropped, a warning without ids is logged, `notifySessionExpired` ends the session and the refresh rejects with `SessionEndedError`, so the request that triggered it is not retried. The signature is not checked: the claim is only compared, and a mismatch can only end the session. A token that is not a JWT with a uuid `sub` is a contract break (`ContractError`, nothing stored; after a refresh, the transient cooldown).

**Session channel (`BroadcastChannel` `job-tracker:session`).** `entities/session/model/session-broadcast.ts` sends `{ v: 1, type: 'signed-in' | 'signed-out', userId }`, checked with zod; a message that does not match is ignored with a warning that carries no message data. Never a token or an email.

- `startSession` (sign-in) announces `signed-in`. `endSession` announces `signed-out` only with `reason: 'signed-out'`, a sign-out in this tab. An expiry is not announced (a refused refresh can be local to one tab), and a session that ended because of another tab is not announced again.
- A channel never receives its own messages, and publishing reuses the tab's listening channel, so a tab does not react to its own sign-in or sign-out.
- `watchSessionChangesElsewhere`, subscribed by `RootLayout`, decides with `decideSessionChange`:

| This tab            | `signed-in` of another user | `signed-in` of the same user | `signed-out` of this user | `signed-out` of another user |
| ------------------- | --------------------------- | ---------------------------- | ------------------------- | ---------------------------- |
| Signed in           | end                         | ignore                       | end                       | ignore                       |
| Loading (`pending`) | restart                     | restart                      | restart                   | restart                      |
| Load failed         | forget token                | forget token                 | forget token              | forget token                 |
| Anonymous           | ignore                      | ignore                       | ignore                    | ignore                       |

- **End** is `endSession(queryClient, { reason: 'ended-elsewhere' })`: the token, the epoch and every other cached query go, the signed-out flag is set, and the guard sends the user to `/login` without a return path. It never sends `POST /auth/logout`, which would end the other tab's new session. A logout of this tab that was running then fails with `SessionEndedError`, which `useLogout` does not report.
- **Restart** is `endTokenSession()` and `resetQueries(['me'])`: every answer of the load in progress is refused, and the session loads again with the cookie as it is now.
- **Forget token** is `setAccessToken(null)`, for a tab whose load failed: no user data is shown, but the refresh may have worked before `/auth/me` failed, so the token in memory can be the earlier user's. Without it, "Try again" goes through the refresh, which refuses a token of another user. The token session is kept, not restarted: a restart would drop a rate-limit wait together with the old epoch.

### Session epoch

`token-store.ts` counts token sessions. `endTokenSession` (used by `endSession`) clears the token and the session subject and moves the epoch on; `startTokenSession` (used by sign-in) stores the new token and its subject and moves the epoch on too, so requests of the previous anonymous or other-user session cannot leak into the new one.

- Every request keeps the epoch it was first sent in (`config.sessionEpoch`), also on its retry.
- The first response interceptor throws `SessionEndedError` for an answer from an ended epoch; a retry of such a request is not sent; a refresh that settles after its epoch ended stores nothing, starts no cooldown and rejects with `SessionEndedError`.
- The query client (`app/query/query-client.ts`) never retries a `SessionEndedError`.

### Sign in and sign up

`useAuthenticate` (`features/auth/model/useAuthenticate.ts`) is one mutation, not retried and not optimistic:

```text
POST /auth/login | /auth/register -> startTokenSession(token) -> GET /auth/me -> startSession(user)
                                                                     | fails
                                                                     v
                                     drop token, best-effort POST /auth/logout (3 s), throw AccountLoadError
```

`startSession` writes the user to the `['me']` query and removes every other cached query and mutation except the running sign-in.

### Route guard

`app/router/routes.tsx` puts `/login` under `RedirectIfSignedIn` and every other route under `RequireSession`, both inside `RootLayout`.

| Session         | `/login`                                       | Protected route                                                                                      |
| --------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `pending`       | Loader from `RootLayout`                       | Loader from `RootLayout`                                                                             |
| `anonymous`     | Sign-in page                                   | Redirect to `/login` (replace) with `state.from`, none after a sign-out                              |
| `authenticated` | Redirect (replace) to `getReturnTarget(state)` | The page inside the app shell (`widgets/app-shell`): sidebar account on desktop, mobile menu account |
| `error`         | Sign-in page                                   | "We could not load your account" with "Try again"                                                    |

The guard only decides access. The account (`SessionUser`) and Sign out (`useLogout`) live in the app shell: the sidebar on desktop and the mobile menu.

`getReturnTarget` (`app/router/return-path.ts`) falls back to the board (`/`) unless every rule holds:

- The state matches `{ from: { pathname, search?, hash? } }`; only those three fields are returned.
- `pathname` starts with a single `/` (no `//` or `/\`) and contains no `\`, `?` or `#`.
- No field contains a control character (C0 or DEL).
- `search` is empty or starts with `?`; `hash` is empty or starts with `#`.
- `pathname` is not `/login`.

### Logout

`useLogout` (`features/auth/model/useLogout.ts`), not retried:

1. `beginLogout` raises the logout gate: `refreshAccessToken` now fails with `SessionEndedError` without a request, so the refresh cookie cannot rotate.
2. `whenRefreshSettled` waits for every refresh already in flight, including those of an ended epoch.
3. `POST /auth/logout`, inside the cross-tab refresh lock; not sent if the session ended while it waited (see "Cross-tab refresh lock").
4. On success, `endSession(queryClient, { reason: 'signed-out' })`: ends the token session (which lowers the gate), clears every other cached query and mutation, sets the signed-out flag and sets `['me']` to `null`, then announces `signed-out` to the other tabs. The guard redirects without a return path.
5. On failure, `endLogout` lowers the gate, the session is kept, the failure is logged and a toast shows `signOutFailureMessage`.

### Error logging

- Request failures are logged only through `toErrorLogContext` (`shared/api/error-log-context.ts`): `errorName`, `status`, `method` and `route` (path without query or hash). `RouteErrorPage`, `app/report-react-error.ts` and `useLogout` use it. The auth form logs only `mode` with `errorName` or a count, and a contract error logs the endpoint and the zod issues without response values.
- The last response interceptor in `client.ts` removes the `Authorization` header and the body from the config of every failed `AxiosError` (and its response config) and drops `error.request`, so no error that leaves `shared/api` carries the bearer or the credentials.

### Known limits

- **Cross-tab refresh race without Web Locks:** in a browser without `navigator.locks`, two tabs refreshing at once can still race on the rotated cookie, and the losing tab is signed out.
- **Account switch without `BroadcastChannel`:** only the refresh guard is left. A tab keeps showing the earlier user's data until its access token expires (at most `JWT_ACCESS_TTL_SECONDS`, 15 minutes by default); the next refresh then ends the session. The API does not check the session id of an access token, so that token stays valid until it expires.
- **Delayed session messages:** a frozen or throttled tab gets the channel's messages late. The refresh guard still refuses another user's token.
- **The client reads the JWT format:** the refresh guard depends on the access token being a JWT with the user id in `sub` (`access-token-payload.interface.ts`). If that changes, the refresh fails as a contract break; returning the user id in the refresh answer would remove the dependency.
- **A signed-out tab does not follow a sign-in elsewhere:** it stays on `/login` until reloaded.
- **A tab without a session user adopts the next refreshed token:** the session subject is unknown on page load and again after every `endSession`. A request that was already on its way when the session ended (before the guard redirected) can trigger a refresh that stores the current cookie owner's token in the now anonymous tab. Requests and retries of the ended epoch are still refused, so no earlier data meets that token, and the next sign-in replaces it.
- **Repeated session messages while loading:** every `signed-in` or `signed-out` message restarts a load in progress, which drops a refresh cooldown of the old epoch. A script on the same origin could use this to skip the client's backoff; the server's rate limit still applies.
- **Refresh timeout after rotation:** if the server rotates the refresh cookie but the answer arrives after the 15 s timeout, the browser never stores the new cookie. The next refresh sends the old one, gets `401` and ends the session. This fails closed (no session survives that should not), but signs the user out unexpectedly. A server-side grace window for the previous token would remove it.
- **Best-effort logout timeout:** when the logout after a failed account load gives up after 3 s, the server session may stay alive until the refresh cookie expires, and a later page load can restore it.
- **Refresh cooldown per tab:** a `429` cooldown in one tab does not stop other tabs from refreshing; the lock only makes them take turns.
- **Some mutations pause while offline:** sign-in, sign-up, sign-out and the application form use TanStack Query's default `networkMode: 'online'`, which pauses a mutation while `navigator.onLine` is false, so no request is sent and the request timeout never starts. Sign-in keeps its form busy, then submits by itself once the browser is back online. The other application writes (moves, next-step and notes saves, contact writes and application deletes) set `networkMode: 'always'` and fail at once instead.
- **Logout after two rotations:** the server keeps only the hash of the token before the last rotation. A client that logs out with a token rotated twice or more finds no session, so the session with the newer token stays alive until it expires or the user logs out again. The logout gate and the cross-tab lock keep the web client from sending an old cookie in normal use.

## Related docs

- [apps/api/docs/authentication.md](../apps/api/docs/authentication.md): the full reference
- [Data model](./data-model.md): `users` and `sessions`
- [apps/web/docs/mvp-plan.md](../apps/web/docs/mvp-plan.md): frontend tasks 13.1 to 13.8
- [apps/api/docs/errors.md](../apps/api/docs/errors.md)
