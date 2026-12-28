# Authentication

Last updated: 2026-12-28

How the Job Tracker API authenticates users: access tokens, refresh token sessions, the global guard and the rate limits around them. The error responses are described in [errors.md, "Authentication errors"](./errors.md#authentication-errors); this document does not repeat them.

Entry points:

- `apps/api/src/auth/auth.module.ts` (`AuthModule`): registers the controller, the services and the global `JwtAuthGuard`
- `apps/api/src/auth/auth.controller.ts` (`AuthController`): the `/api/v1/auth/...` endpoints
- `apps/api/src/auth/auth.service.ts` (`AuthService`): registration, login, refresh token rotation, logout, current user
- `apps/api/src/throttling/throttling.module.ts` (`ThrottlingModule`): the global, Redis-backed rate limit guard
- `apps/api/src/users/users.module.ts` (`UsersModule`): user accounts (`UsersService`, `UserMapper`)

## Overview

- **Access token:** a short-lived JWT, sent by the client as `Authorization: Bearer <token>`. It is stateless: the guard checks the signature and expiry only, without a database query.
- **Refresh token:** a random opaque token (not a JWT) in an HttpOnly cookie. It belongs to a row in the `sessions` table and is rotated on every refresh.
- **Session:** created by register or login, with an absolute lifetime that refreshing never extends.

```text
 Browser (web app)                         API (Nest.js)
 -----------------                         ------------------------------------------
 Authorization: Bearer <JWT>  ---------->  AppThrottlerGuard  (Redis counters, per IP)
 Cookie: refresh_token=...                     |
   (only to /api/v1/auth)                  JwtAuthGuard  (skipped for @Public())
                                               |    JwtStrategy: HS256, sub + sid
                                           AuthController
                                               |
                                           AuthService ---- UsersService --> users
                                               |      \---- sessions (TypeORM) --> sessions
                                               |
                                           AccessTokenService (JwtService)
                                           RefreshTokenService (random + SHA-256)
                                           PasswordHasher (argon2id)
```

## Endpoints

All routes live under `/api/v1/auth` (`AUTH_ROUTE` in `apps/api/src/auth/auth.constants.ts`). The OpenAPI document (Swagger UI at `/api/docs`, development only) describes the request and response schemas. In Swagger UI, calling `register`, `login` or `refresh` fills in the "Authorize" dialog with the returned access token, and the token is kept across page reloads.

| Method and path              | Access token | Rate limit (per IP) | Success                                                            | Errors             |
| ---------------------------- | ------------ | ------------------- | ------------------------------------------------------------------ | ------------------ |
| `POST /api/v1/auth/register` | no (public)  | 5 per minute        | `201`, `AccessTokenResponseDto`, sets the `refresh_token` cookie   | 400, 409, 429, 503 |
| `POST /api/v1/auth/login`    | no (public)  | 5 per minute        | `200`, `AccessTokenResponseDto`, sets the `refresh_token` cookie   | 400, 401, 429, 503 |
| `POST /api/v1/auth/refresh`  | no (public)  | 10 per minute       | `200`, `AccessTokenResponseDto`, sets a new `refresh_token` cookie | 401, 429, 503      |
| `POST /api/v1/auth/logout`   | no (public)  | 10 per minute       | `204`, deletes the cookie's session and always clears the cookie   | 429, 503           |
| `GET /api/v1/auth/me`        | yes          | 100 per minute      | `200`, `UserResponseDto` (`id`, `email`, `createdAt`)              | 401, 429, 503      |

Request and response DTOs:

- `RegisterDto` (`apps/api/src/auth/dto/register.dto.ts`): `email` (at most 254 characters, trimmed and lowercased before validation), `password` (8 to 128 characters).
- `LoginDto` (`apps/api/src/auth/dto/login.dto.ts`): same `email` rules; `password` must be non-empty and at most 128 characters, with no minimum, so a later policy change never locks out older accounts.
- `AccessTokenResponseDto` (`apps/api/src/auth/dto/access-token-response.dto.ts`): `accessToken`, `tokenType` (always `Bearer`), `expiresIn` (seconds). The refresh token is never in a response body.
- `UserResponseDto` (`apps/api/src/users/dto/user-response.dto.ts`): built by `UserMapper`; never contains the password hash.

## Access token

Issued by `AccessTokenService.issue` (`apps/api/src/auth/access-token.service.ts`), configured by `JwtConfigFactory` (`apps/api/src/auth/jwt-config.factory.ts`).

| Property  | Value                                                                                           |
| --------- | ----------------------------------------------------------------------------------------------- |
| Algorithm | HS256 only (`ACCESS_TOKEN_ALGORITHM`); verification rejects any other `alg`                     |
| Secret    | `JWT_ACCESS_SECRET` (at least 32 characters)                                                    |
| Claims    | `sub` = user id, `sid` = session id (both UUIDs), plus `iat` and `exp`                          |
| Issuer    | `iss` = `job-tracker-api` (`ACCESS_TOKEN_ISSUER`); any other value or none is rejected          |
| Audience  | `aud` = `job-tracker-api:access` (`ACCESS_TOKEN_AUDIENCE`); any other value or none is rejected |
| Lifetime  | `JWT_ACCESS_TTL_SECONDS` (60 to 3600, default 900)                                              |
| Transport | `Authorization: Bearer <token>`                                                                 |

`JwtStrategy` (`apps/api/src/auth/strategies/jwt.strategy.ts`) verifies the token (signature, algorithm, issuer, audience, expiry) and turns `sub` and `sid` into an `AuthenticatedUser` (`userId`, `sessionId`); a non-UUID claim is rejected. The strategy does not read the database, so a token stays valid until it expires, also after logout (see [Logout](#logout)).

## Refresh token cookie

Created by `RefreshTokenService` (`apps/api/src/auth/refresh-token.service.ts`) and written by `RefreshTokenCookie` (`apps/api/src/auth/refresh-token-cookie.service.ts`).

- The token is 32 random bytes as base64url. Only its SHA-256 hash is stored (`sessions.refresh_token_hash`, unique), and the presented token is compared with `timingSafeEqual`.
- The cookie:

  ```text
  Set-Cookie: refresh_token=<token>; Max-Age=<seconds left in the session>; Path=/api/v1/auth; HttpOnly; Secure; SameSite=Strict
  ```

  - `HttpOnly`: JavaScript cannot read it.
  - `Secure`: always set, also in development.
  - `SameSite=Strict`: never sent on cross-site requests.
  - `Path=/api/v1/auth`: sent only to the auth endpoints.
  - `Max-Age`: the whole seconds left until the session's absolute expiry, so the cookie and the session end together.

- Logout clears the cookie with the same path and flags (`RefreshTokenCookie.clear`).
- Cookies are parsed by `cookie-parser` in `configureApp` (`apps/api/src/app.setup.ts`). They are unsigned on purpose: the token is random and checked against its stored hash.

## Sessions

One row in `sessions` per login (`Session` entity in `apps/api/src/auth/entities/session.entity.ts`, migrations `apps/api/src/database/migrations/1794077002251-CreateSessions.ts` and `apps/api/src/database/migrations/1798412472160-AddSessionPreviousRefreshTokenHash.ts`): `id` (the `sid` claim), `user_id` (foreign key to `users`, `ON DELETE CASCADE`, indexed), `refresh_token_hash`, `previous_refresh_token_hash` (nullable, indexed), `expires_at`, `created_at`, `last_used_at`, `user_agent` (truncated to 512 characters) and `ip`. Sessions are never returned by the API.

- **Previous token hash:** on every rotation `previous_refresh_token_hash` takes the hash of the token being replaced; it is `null` until the first rotation after the column was added. Logout matches it (see [Logout](#logout)); refresh never accepts it, and only `refresh_token_hash` is checked.
- **Absolute expiry:** `expires_at` is set to now + `REFRESH_TOKEN_TTL_SECONDS` (3600 to 7776000, default 2592000 = 30 days) at register or login, and refresh never moves it. After that the user must log in again.
- **Several sessions per user:** every login opens a new session (for example one per device); logout ends only the current one.

## Flows

### Register

`AuthService.register`:

1. Normalizes the email (trim, lowercase) and hashes the password with argon2id (`PasswordHasher`, OWASP minimum cost from `ARGON2_OPTIONS`) before any transaction opens.
2. In one transaction: checks that the email is free, inserts the user and inserts the first session.
3. A taken email, or a concurrent registration that loses the race on `UQ_users_email`, returns `409 conflict` with a generic detail.
4. Signs the access token; the controller sets the cookie and returns `201`.

**Enumeration trade-off:** answering `409` reveals that an email has an account. This is a deliberate usability choice (a clear message on the sign-up form), limited by the 5 per minute registration rate limit and stated in the OpenAPI description of `POST /auth/register`. Login does not have this property (see below).

### Login

`AuthService.login` finds the user by normalized email and verifies the password. For an unknown email it runs `PasswordHasher.verifyDummy` against a hash with the same cost, so an unknown email and a wrong password return the same `401` after the same work. On success it inserts a new session and returns the tokens.

### Refresh (rotation)

`AuthService.refresh` reads the token from the cookie and:

1. Rejects a missing token, or one whose hash matches no session, with `401`.
2. Deletes an expired session and rejects with `401`.
3. Rotates the token with **one conditional UPDATE** on `sessions`: `WHERE id = ? AND refresh_token_hash = <current hash> AND expires_at > now`, setting the new hash, `previous_refresh_token_hash` to the replaced hash and `last_used_at`. If no row was updated (the token was already rotated by another request), it rejects with `401`.
4. Returns a new access token and sets the new cookie, with `Max-Age` computed from the unchanged `expires_at`.

The old refresh token stops working as soon as the UPDATE commits. Every rejection is logged with a reason (`AuthFailureReason` in `apps/api/src/auth/enums/auth-failure-reason.enum.ts`) and user and session ids only; the client always gets the same `401`. A missing cookie (`missing-refresh-token`) is routine for signed-out visitors and is logged at DEBUG; the other reasons are logged at WARN.

**Concurrent refreshes:** two requests with the same token race on the conditional UPDATE; exactly one succeeds and the other gets `401`. Clients must therefore **single-flight** refreshes: run at most one refresh at a time (across tabs as well) and let other requests wait for its result instead of starting their own.

### Logout

`POST /auth/logout` is public: it needs only the refresh token cookie, so it works when the access token is missing or has expired. `AuthService.logout` deletes the session whose `refresh_token_hash` or `previous_refresh_token_hash` equals the hash of the cookie's token, in one `DELETE ... RETURNING` statement. So a token that was rotated once still ends its session, also when a refresh rotates it just before the logout. If a refresh holds the row lock, the DELETE waits and PostgreSQL re-checks it against the row's new version (READ COMMITTED), which still keeps the token's hash as its previous hash.

Only one rotation back is covered: a token rotated twice or more matches nothing, and its logout is a no-op. Logout has no expiry check, so an expired session whose row still exists is deleted too. The controller **always** clears the cookie and returns `204`, also when the cookie is missing or the session is unknown (already logged out, rotated twice or more, or its row is gone). The response therefore reveals nothing about the token, and repeating logout is harmless. It has its own rate limit (`LOGOUT_THROTTLE`, 10 per minute per IP).

**Security note:** whoever holds the previous token can force a logout of that session. This window lasts until the session's next rotation moves the hash on, or until the session row is deleted if it never rotates again. It gives no access: refresh still accepts only the current token, and no data or access token comes from it.

Because the guard is stateless, **the access token stays valid until it expires** (at most `JWT_ACCESS_TTL_SECONDS`) after logout. The client must discard it.

**CSRF:** logout needs no access token, so the refresh cookie is its only credential. The cookie is `SameSite=Strict`, so a cross-site request does not carry it and cannot log the user out. Even if it did, the worst case is a forced logout: no data is exposed or changed, and an access token the attacker does not have stays valid only until it expires.

### Current user

`GET /auth/me` returns the account of the token's `sub`. If the account no longer exists, it answers `401` like any other invalid token.

## Sequence: register, me, refresh, logout

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant A as API
    participant DB as PostgreSQL
    participant R as Redis

    B->>A: POST /api/v1/auth/register {email, password}
    A->>R: count request (register: 5/min per IP)
    A->>DB: BEGIN; check email; INSERT users; INSERT sessions; COMMIT
    A-->>B: 201 {accessToken, tokenType, expiresIn} + Set-Cookie refresh_token

    B->>A: GET /api/v1/auth/me (Authorization: Bearer)
    A->>R: count request (default: 100/min per IP)
    Note over A: JwtAuthGuard verifies HS256 signature and exp (no DB)
    A->>DB: SELECT user by sub
    A-->>B: 200 {id, email, createdAt}

    B->>A: POST /api/v1/auth/refresh (Cookie: refresh_token)
    A->>R: count request (refresh: 10/min per IP)
    A->>DB: SELECT session by token hash
    A->>DB: UPDATE sessions SET new hash, previous hash = old hash WHERE id, old hash, expires_at > now
    A-->>B: 200 {accessToken, ...} + Set-Cookie new refresh_token (same session end)

    B->>A: POST /api/v1/auth/logout (Cookie: refresh_token, no access token needed)
    A->>R: count request (logout: 10/min per IP)
    A->>DB: DELETE session WHERE current hash OR previous hash = token hash RETURNING id, user_id (one statement)
    A-->>B: 204 + cleared refresh_token cookie (always)
    Note over B,A: The access token stays valid until exp; the client discards it
```

The flow is covered in `apps/api/test/auth.e2e-spec.ts`: a short smoke test (`completes a smoke run of the session flow: register, me, refresh, logout`) plus focused tests per step, such as replaying a refresh token after rotation and refreshing after logout.

## Global authentication guard

`JwtAuthGuard` (`apps/api/src/auth/guards/jwt-auth.guard.ts`) is registered as an `APP_GUARD` in `AuthModule`, so **every route requires an access token by default**. A forgotten decorator fails closed with `401`.

- `@Public()` (`apps/api/src/common/decorators/public.decorator.ts`) on a handler or controller skips the guard. Public today: register, login, refresh, logout, `GET /api/v1/health` and `GET /api/v1/health/live`.
- Every failure (no token, bad signature, expired, invalid claims) becomes the same `InvalidAccessTokenException` (`unauthenticated`, 401).
- `@CurrentUser()` (`apps/api/src/common/decorators/current-user.decorator.ts`) injects the `AuthenticatedUser`. Handlers pass `userId` from it to services and never read a user id from the body or query; this is the basis of the per-user ownership checks.

## Rate limiting

`ThrottlingModule` registers `AppThrottlerGuard` (`apps/api/src/throttling/app-throttler.guard.ts`) as a global guard. `AppModule` imports `ThrottlingModule` before `AuthModule`, so the rate limit runs **before** authentication and also counts requests with invalid tokens.

| Route                        | Limit per client IP | Constant                      |
| ---------------------------- | ------------------- | ----------------------------- |
| `POST /auth/login`           | 5 per minute        | `LOGIN_THROTTLE`              |
| `POST /auth/register`        | 5 per minute        | `REGISTER_THROTTLE`           |
| `POST /auth/refresh`         | 10 per minute       | `REFRESH_THROTTLE`            |
| `POST /auth/logout`          | 10 per minute       | `LOGOUT_THROTTLE`             |
| `POST /applications/extract` | 5 per minute        | `VACANCY_EXTRACTION_THROTTLE` |
| every other route            | 100 per minute      | `DEFAULT_THROTTLE`            |
| `GET /api/v1/health`         | not limited         | `@SkipThrottle()`             |
| `GET /api/v1/health/live`    | not limited         | `@SkipThrottle()`             |

The constants live in `apps/api/src/throttling/throttling.constants.ts`.

- Counters are stored in Redis through the shared client (`ThrottlerConfigFactory`, `@nest-lab/throttler-storage-redis`), so all API instances share them.
- Over the limit: `429 rate-limited` with `Retry-After` and `retryAfterSeconds`.
- **Fails closed:** if Redis fails, the request is rejected with `503 service-unavailable` instead of passing unlimited. The health endpoint is not limited, so it still answers.
- The client IP is `request.ip`: the socket address by default. When `ORIGIN_SECRET` is set, trust proxy is on and `request.ip` is the leftmost `X-Forwarded-For` entry (see "Trusted proxy and origin secret" below). Without the secret, behind a reverse proxy all clients would share one counter.

## Trusted proxy and origin secret

In production the browser reaches the API through Vercel (a rewrite), and Render's edge forwards to the API. Without a proxy setting, `req.ip` would be the proxy's address, so all users would share one rate-limit bucket and one session IP. Trusting `X-Forwarded-For` blindly is unsafe, because the Render URL is public and a direct caller can forge the header.

The fix uses two parts, controlled by `ORIGIN_SECRET` (optional, at least 32 characters, `openssl rand -hex 32`):

- **Set:** the proxy sends the same value as the `X-Origin-Secret` header on every proxied request, and overwrites `X-Forwarded-For` with the real client. The API answers `403 forbidden` to any request without the matching header, except `GET` and `HEAD` on `/api/v1/health/live` (exact path, query string allowed). Only then is `X-Forwarded-For` trusted: `req.ip` is its leftmost entry, which feeds the rate limits and the stored session IP. The check runs before CORS, body parsing, rate limiting and guards, so a rejected request creates no counter and parses no body. The header is compared as SHA-256 digests with `timingSafeEqual`, and a repeated or missing header is rejected.
- **Not set** (local, docker compose, CI): the API serves direct requests, trust proxy stays off, and `X-Forwarded-For` is ignored. Set `REQUIRE_ORIGIN_SECRET=true` in hosting: startup then fails when `ORIGIN_SECRET` is missing or blank, so a lost secret cannot silently switch the check off. Compose, CI and local runs keep the default `false`.

Operational notes:

- The proxy must strip any `X-Origin-Secret` that the client sends and set its own, and must overwrite `X-Forwarded-For`. Otherwise a client could pass the check or fake its IP.
- Render's health check uses `GET /api/v1/health/live`, because `GET /api/v1/health` would get `403` from the public URL once `ORIGIN_SECRET` is set. The liveness route touches no dependency and does not keep Neon awake.
- The image `HEALTHCHECK` (`apps/api/Dockerfile`) calls `GET /api/v1/health` on `127.0.0.1` and sends the `X-Origin-Secret` header when `ORIGIN_SECRET` is set, so it works with and without the secret.

## Browser requirements

- **Same-site deployment:** the cookie is `SameSite=Strict`, so the web app and the API must be on the same site (same registrable domain, for example `app.example.com` and `api.example.com`, or one origin). Production uses one origin: the browser calls `/api/*` on the web app's address and Vercel proxies it to Render (see [docs/deployment.md](../../../docs/deployment.md)), so the cookie belongs to the web app's address. Together with JSON-only request bodies, this is the CSRF protection.
- **CORS with credentials:** `configureApp` enables CORS for the origins in `CORS_ORIGIN` with `credentials: true` and allows the `Authorization` header. A web app on another origin must send auth requests with `credentials: 'include'`, so the browser stores and sends the cookie. Our web app calls its own origin, so `same-origin` is enough.
- **Secure cookie on localhost:** the cookie is always `Secure`. Chrome and Firefox accept Secure cookies from `http://localhost`, but Safari may reject them; use another browser or HTTPS for local development in that case.
- **Access token storage:** keep the access token in memory, not in `localStorage`; after a page reload, call `POST /auth/refresh` to get a new one.

## Configuration

Validated at startup by `EnvironmentVariables` in `apps/api/src/config/env.validation.ts`; documented values are in `apps/api/.env.example`.

| Variable                                     | Rule                     | Default     | Used for                                                                                                                                          |
| -------------------------------------------- | ------------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `JWT_ACCESS_SECRET`                          | required, 32+ characters | none        | Signing and verifying access tokens                                                                                                               |
| `JWT_ACCESS_TTL_SECONDS`                     | 60 to 3600               | `900`       | Access token lifetime                                                                                                                             |
| `REFRESH_TOKEN_TTL_SECONDS`                  | 3600 to 7776000          | `2592000`   | Absolute session lifetime                                                                                                                         |
| `CORS_ORIGIN`                                | comma-separated origins  | none        | Allowed browser origins (with credentials); with `NODE_ENV=production` only `https://`, plus `http://localhost` and `http://127.0.0.1` (any port) |
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` | see `.env.example`       | port `6379` | Rate limit counters                                                                                                                               |
| `REDIS_DB`                                   | integer 0 to 15          | `0`         | Redis logical database; e2e tests use `1`                                                                                                         |

## Logging

Auth events are logged with user and session ids and a failure reason only. The email, password, tokens, user agent and IP address are never logged (see the `AuthService` JSDoc).

## Related docs

- [errors.md](./errors.md): problem document format; ["Authentication errors"](./errors.md#authentication-errors) lists the 401, 409, 429 and 503 responses of these endpoints.
- [docs/deployment.md](../../../docs/deployment.md): the production setup, including how to rotate `ORIGIN_SECRET`.
- [testing.md](./testing.md): unit and e2e tests, including the PostgreSQL and Redis they need.
