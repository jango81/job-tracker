# Frontend architecture

Last updated: 2026-12-29

How the web app (`apps/web`) works: its layers, routes and cache keys, what happens when a card moves, and how the session stays alive. The look of the app and the shared components are in [the UI kit doc](./web-ui-kit.md).

Entry points:

- `apps/web/src/main.tsx`: starts the app; `apps/web/src/app/start-app.ts` shows a message when the start fails, `apps/web/src/app/render-app.tsx` mounts `App` with the root error handlers
- `apps/web/src/app/App.tsx`: the providers (query client, toasts, router)
- `apps/web/src/app/router/routes.tsx`: every route
- `apps/web/src/app/query/query-client.ts`: the query defaults
- `apps/web/src/shared/api/client.ts`: `api`, the only HTTP client

## Architecture

```text
 main.tsx -> render-app -> App: QueryClientProvider > ToastProvider > RouterProvider
                                                           |
 pages  ----------- (inside widgets/app-shell) <-----------+
   |  read: useBoard, useApplication, ...     write: useMoveApplication, page mutations
   v                                            |
 TanStack Query cache <--- optimistic write ----+
   |                                            |
   +----------------> shared/api (axios) <------+
                      bearer token, 401 refresh, typed errors
                               |
                               v  /api/v1 (same origin, proxied by Vite; by Vercel in production)
                              API
```

There is no global store. Server data lives in the TanStack Query cache, filters live in the URL, and everything else is component state. The access token is the exception: it is a module variable in `shared/api`.

## Layers

The code follows a light Feature-Sliced Design. A file imports only from layers below its own, and reaches another slice only through that slice's `index.ts`.

| Layer (top to bottom) | Slices                                                                              | Purpose                                                                   | Depends on                       |
| --------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------- |
| `app`                 | (none; `query`, `router`, `styles`)                                                 | Providers, routes and guards, query defaults, global styles               | every layer below                |
| `pages`               | `board`, `application-detail`, `application-form`, `contacts`, `login`, `not-found` | One slice per screen, with the logic only that screen needs               | `features`, `entities`, `shared` |
| `widgets`             | `app-shell`                                                                         | Sidebar, mobile menu and mobile search around the signed-in pages         | `features`, `entities`, `shared` |
| `features`            | `auth`, `move-application`                                                          | User actions that more than one place needs                               | `entities`, `shared`             |
| `entities`            | `application`, `session`                                                            | Schemas, requests, query keys and hooks, and small UI of a domain concept | `shared`                         |
| `shared`              | (none; `api`, `lib`, `ui`)                                                          | HTTP client, helpers and the UI kit; knows nothing about the domain       | nothing in the app               |

A write used by one page stays in that page: saving notes is in `pages/application-detail/model`. Moving a card is a feature because both the board and the detail page do it.

[Steiger](../apps/web/steiger.config.ts) checks the structure with the recommended Feature-Sliced rules. It runs with oxlint in `pnpm lint`, and in CI.

## Routes

| Path                     | Page                                       | Access                                               |
| ------------------------ | ------------------------------------------ | ---------------------------------------------------- |
| `/login`                 | `LoginPage` (sign in and sign up)          | Everyone; a signed-in user is redirected away        |
| `/`                      | `BoardPage`                                | Session required                                     |
| `/applications/new`      | `ApplicationFormPage` with `mode="create"` | Session required                                     |
| `/applications/:id`      | `ApplicationDetailPage`                    | Session required                                     |
| `/applications/:id/edit` | `ApplicationFormPage` with `mode="edit"`   | Session required                                     |
| `/contacts`              | `ContactsPage`                             | Session required                                     |
| `*`                      | `NotFoundPage`                             | Session required, so an anonymous user sees `/login` |

The guards are layout routes in `apps/web/src/app/router/components`:

```text
RootLayout                 waits for the session; error boundary: RouteErrorPage
|- RedirectIfSignedIn
|  '- /login
'- RequireSession
   |- AppShell             sidebar or mobile menu, and <main>
   |  '- /, /applications/..., /contacts
   '- *                    outside the shell: no navigation, its own <main>
```

- **`RootLayout`** shows one full-page loader until the session is known, so no page or guard handles "still loading". It also listens for the session ending, here or in another tab.
- **`RequireSession`** is the only place that sends an anonymous user to `/login`. If the session could not be loaded (for example, the API is down), it shows an error with "Try again" instead, because the user may well be signed in.
- **`RouteErrorPage`** catches a failed render and a failed page chunk. It logs safe fields only and never shows the error message.
- **Lazy loading:** every page is a separate chunk, loaded by the route's `lazy` function. The shell and the guards are in the main bundle.

**Return path.** `RequireSession` passes the requested location to `/login` in the router state, and `RedirectIfSignedIn` navigates there once the session starts. `apps/web/src/app/router/return-path.ts` accepts only a path inside the app and otherwise falls back to the board. It drops `?q=`, so the next person to sign in on this tab does not get someone else's search. After a sign-out no path is passed: the user chose to leave.

### State in the URL

| Page                | Parameter   | Meaning                                                                          |
| ------------------- | ----------- | -------------------------------------------------------------------------------- |
| `/`                 | `?q=`       | Search text                                                                      |
| `/`                 | `?filter=`  | Next-step chip: `overdue` or `soon`; absent means all                            |
| `/`                 | `?stage=`   | Selected stage tab on mobile; absent means Applied. The desktop board ignores it |
| `/applications/new` | `?stage=`   | The stage the form starts with                                                   |
| `/contacts`         | `?q=`       | Search text                                                                      |
| `/contacts`         | `?contact=` | The open contact                                                                 |

An unknown `filter` or `stage` falls back to its default. Filtering happens in the browser on cached data, so these values are not part of any query key. Typing updates the URL with `replace`, so Back leaves the page instead of undoing letters (`useBoardFilters`, `useContactSearch`).

## Query keys

Keys come from two factories: `applicationKeys` (`apps/web/src/entities/application/api/application.keys.ts`) and `sessionKeys` (`apps/web/src/entities/session/api/session.keys.ts`). `sessionKeys` is private to its slice. Paths below are relative to `/api/v1`.

| Key                              | Data and endpoint                                                       | Read by                                                                                          | Changed by                                                                                                                                                                                                                           |
| -------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `['board']`                      | All stages with their cards, `GET /board`                               | `useBoard`: board, app shell (mobile menu counts, mobile search), application picker on contacts | **Written** by a move, a next-step save and a contact delete (at once), and by a contact add or edit and an application delete (after the answer). **Invalidated** by every application and contact write                            |
| `['application', id]`            | One application with its contacts, `GET /applications/:id`              | `useApplication`, through `useApplicationLoad`: detail page, edit form                           | **Written** by a move, a next-step save, a notes save and a contact delete (at once), and by a contact add or edit and the edit form (after the answer). **Invalidated** by all of them. **Removed** when the application is deleted |
| `['application', id, 'history']` | Status changes, `GET /applications/:id/history`                         | `useApplicationHistory`: detail page                                                             | Never written. Reloads together with `['application', id]`, whose key is its prefix                                                                                                                                                  |
| `['contacts']`                   | Contacts of all applications, `GET /contacts`                           | `useContacts`: contacts page, mobile search                                                      | Never written. **Invalidated** by a move, a contact add, edit or delete, an application delete and the edit form, because the list shows the stage, company and role too                                                             |
| `['extraction-availability']`    | Autofill status and quota, `GET /applications/extract/availability`     | `useExtractionAvailability`: create form                                                         | **Written** (the quota) by a successful autofill. **Read again** after a failed or cancelled one                                                                                                                                     |
| `['me']`                         | The account, or `null` when anonymous, `GET /auth/me`                   | `useMe`: guards, `RootLayout`, app shell                                                         | **Written** by `startSession` and `endSession`. **Reset** when another tab changes the session while this one is loading                                                                                                             |
| `['session', 'signed-out']`      | A flag with no endpoint: the session ended by a sign-out, not an expiry | `useMe`                                                                                          | **Written** by `endSession`, removed by the next sign-in                                                                                                                                                                             |

Creating an application invalidates only `['board']`.

Mutation keys let the app find writes that are still pending: `applicationWriteKeys` (`['application-write', ...]` with `move`, `next-step`, `notes`, `delete` and `contact`), `['session', 'authenticate']` and `['session', 'logout']`. The application form has no mutation key.

### Defaults

Set in `createQueryClient`:

- **`staleTime` is 30 seconds.** Only this user changes the data, so short reuse between pages is safe.
- **Retries:** a network error or a `5xx` is retried up to 3 times. A `4xx`, a response that breaks its schema (`ContractError`) and an answer from an ended session are not, because repeating them cannot help.
- **Logging:** a query that fails with a network error or a `5xx` is logged once, after the last retry: as a warning if cached data is still on screen, otherwise as an error. A `4xx` and an ended session are not logged, and a `ContractError` was already logged by the response parser.

`['me']` overrides these: it never goes stale and is not retried automatically. The session changes only through events that write the cache themselves.

`['extraction-availability']` is read on every visit to the create form and is not retried: without an answer the form has no autofill.

### When the session ends

`endSession` clears every query except `['me']`, every mutation, and this tab's recent searches, then sets `['me']` to `null`. Keeping that one query lets the mounted guards react to the change. The next user therefore never sees the previous user's data. `startSession` does the same clean-up on sign-in, in case anything was left.

A page can stay mounted for a moment after that. The data hooks remember the session they were mounted in and do not fetch in a later one, so the cleared cache is not filled again.

## Moving a card

All moves go through `useMoveApplication` (`apps/web/src/features/move-application/model/use-move-application.ts`). There are three ways to start one:

| Start                                               | Target position                                                                                                              |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Drag and drop on the desktop board (`BoardColumns`) | The slot under the pointer, converted from the visible cards to the full board, so cards hidden by a filter keep their place |
| "Move" button and `StagePicker` on the board        | The end of the chosen stage                                                                                                  |
| Stage select on the detail page (`useStageChange`)  | The end of the chosen stage, sent as `END_OF_STAGE_POSITION`, which the API clamps                                           |

Dragging works with a mouse or touch from 768px up. The "Move" button covers keyboards and mobile. A drop that changes nothing sends nothing.

```mermaid
sequenceDiagram
    actor U as User
    participant H as useMoveApplication
    participant C as Query cache
    participant A as API
    U->>H: drop or choose a stage
    H->>C: cancel running loads of the board and the application
    H->>C: move the card, set the new stage
    Note over U,C: the card is in its new place, marked "saving"
    H->>A: PATCH /applications/:id/move { status, position }
    alt saved
        A-->>H: 200
    else failed
        A-->>H: error
        H->>C: put this card and its stage back
        H-->>U: toast with Retry
    end
    H->>C: invalidate board, application and contacts
    C->>A: load the server's version
```

1. **Cancel.** Running loads of `['board']` and `['application', id]` are cancelled. Otherwise an older answer could arrive after the next step and undo it. The history load is left running.
2. **Remember.** The hook keeps the card's old place, its old stage and the current session number. It does not keep a copy of the board (see step 5).
3. **Write.** `moveCardLocally` reorders the cached board the way the API will, and the cached application gets the new stage. The hook also renders its component immediately, so the drop does not flash the old order.
4. **Send.** `PATCH /api/v1/applications/:id/move` with `{ status, position }`. The body is a target, not a difference, so sending it twice is harmless. On the server, the status, positions and history change in one transaction (see [the position algorithm](./position-algorithm.md)). The response body is not used.
5. **Roll back on failure.** Only this card returns to its old place. Restoring a copy of the whole board would also undo other moves that are still being saved.
6. **Reload.** After success or failure the affected queries are invalidated, and the server's order replaces the local one.

**What the user sees.** On the board, a card is marked `saving` until its request settles, and `rolled-back` for 2 seconds after a rollback. On both pages an error toast says "Couldn't move {company}." with a Retry button. If the application no longer exists, the toast says so and has no Retry. Retry does nothing if the card has been moved again since. Offline, a move fails at once rather than waiting for a connection, because a reload would silently lose it.

### Several writes at once

Moves, next-step and notes saves, contact writes and application deletes share one mutation scope, `applicationWriteScope` in `apps/web/src/entities/application/api/application-writes.ts`.

- **One request at a time.** Moves and field saves change the cache immediately, but their requests go out in the order they were made. A position is only correct if the moves before it are already saved.
- **Reload after the last write.** The board reloads once no application write is waiting, and an application once none of its own is. An earlier reload would undo changes that are not saved yet. The contact list is never written optimistically, so it reloads after each write that affects it.
- **Same card moved twice, first move fails.** The card stays where the second move put it and no toast appears. The second move takes over the original place, so if it fails too, the card returns to where it really was.
- **An earlier move of another card fails.** A later card can briefly be one slot off. The final reload corrects it.
- **The session ends meanwhile.** The failure and reload steps are skipped, because the cache may already belong to another user.

Next-step and notes saves follow the same pattern for their own fields (`useSaveApplicationFields`). Contact deletes are optimistic too. Adding or editing a contact, deleting an application and the application form wait for the server. The form is outside the shared scope.

**Company logo in the form.** The form derives the logo, it does not track it. A draft logo (create) or the saved one (edit) is shown and sent only while the Company field names its company, using the same rule as the API's `CompanyNameMatcher` (`pages/application-form/model/company-match.ts`, which mirrors it; the two tests are kept in step). A draft logo belongs to the page's company, so a typed company that differs keeps it hidden until "Use this". Create sends `logoDraftId` only while the logo shows; edit sends `logoUrl: null` only after "Remove logo" on a saved logo. The API clears a saved logo itself on a non-matching company, so edit sends nothing for that.

## Keeping the session alive

This section covers the browser side. Token formats, cookie flags, the server's rotation rules and the full edge cases are in [the authentication flow](./authentication-flow.md).

**Where the tokens are.** The access token is a variable in `apps/web/src/shared/api/token-store.ts`, never in browser storage, so a page reload starts without one. The refresh token is an `HttpOnly` cookie that the code cannot see. `api` adds the access token only to requests to our own API.

**On page load.** `useMe` runs `loadSession`: with no token in memory it calls `POST /auth/refresh`, then `GET /auth/me`. A `401` means the user is anonymous. Any other failure is an error with "Try again", not a sign-out.

### When a request gets a 401

This is handled in `apps/web/src/shared/api/auth-refresh.ts`, so requests and hooks need no code for it.

1. The sign-in, sign-up, refresh and sign-out endpoints are skipped: their `401` is a real answer, such as a wrong password.
2. If another request has already fetched a newer token, the request is repeated with it.
3. Otherwise the token is refreshed. **Requests that fail together share one refresh.** The cookie changes on every refresh, so a second refresh with the old cookie would be refused and sign the user out.
4. The request is repeated once. A second `401` goes to the caller.

**Across tabs.** Tabs share the cookie but not the token, so the same race exists between them. Each refresh runs inside a Web Lock (`job-tracker:auth-refresh`), and a tab that waited sends the cookie the previous tab received. Sign-in, sign-up and sign-out take the same lock because they also replace or clear the cookie. In a browser without Web Locks the request runs without one, and the race remains possible.

**Timeouts.** A request fails after 15 seconds, like an unreachable server. The best-effort sign-out (3 seconds) and the vacancy extraction (45 seconds) set their own limit. The timeout also limits how long one tab can hold the lock.

### What ends the session

| Event                                                                        | Session                                                                  |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| The refresh is refused (`401`)                                               | Ends; `/login` keeps the return path                                     |
| The refresh returns another user's token                                     | Ends; the token is not stored                                            |
| Sign-out succeeds                                                            | Ends without a return path; other tabs are told                          |
| Another tab signs this user out, or signs in as someone else                 | Ends without a return path                                               |
| The refresh fails for another reason (network, timeout, `5xx`, bad response) | Kept; the request fails and refreshes pause for 5 seconds                |
| The refresh is rate limited (`429`)                                          | Kept; refreshes pause for as long as the server asks, at most 60 seconds |
| The repeated request gets another `401`                                      | Kept; the caller gets the error                                          |
| Sign-out fails                                                               | Kept; a toast explains it                                                |

During a pause, a request that needs a refresh fails at once with the error that started the pause, so a struggling API is not flooded. "Try again" on the session error screen skips the 5-second pause but not a rate limit.

**Late answers.** Each tab numbers its sessions (`getSessionEpoch`). A request carries the number it was sent under, and an answer from an ended session is refused with `SessionEndedError`. A slow response therefore cannot bring back an old token or show one user's data to another.

**Changes in other tabs.** Sign-in and sign-out are announced over a `BroadcastChannel` (`job-tracker:session`) that carries only the event and the user id. `RootLayout` subscribes through `watchSessionChangesElsewhere`. An expired session is not announced, since a refused refresh can concern one tab only. A signed-out tab does not follow a sign-in made elsewhere; it needs a reload.

## External dependencies

| Package                              | Used for                                       |
| ------------------------------------ | ---------------------------------------------- |
| `react-router`                       | Routes, guards, lazy pages, URL state          |
| `@tanstack/react-query`              | Server data, cache, mutations                  |
| `axios`                              | HTTP, inside `shared/api` only                 |
| `zod`                                | Checking API responses, forms and router state |
| `@dnd-kit/core`, `@dnd-kit/sortable` | Drag and drop on the board                     |
| `react-hook-form`                    | Forms                                          |
| `radix-ui`, `lucide-react`           | Accessible UI primitives and icons             |

## Related docs

- [Web UI kit and theming](./web-ui-kit.md)
- [Authentication flow](./authentication-flow.md): both sides in detail, with known limits
- [Position algorithm](./position-algorithm.md): what the API does with a move
- [Data model](./data-model.md)
- [API errors](../apps/api/docs/errors.md)
- [Web e2e tests](../apps/e2e/docs/e2e.md)
- [Frontend MVP plan](../apps/web/docs/mvp-plan.md)
