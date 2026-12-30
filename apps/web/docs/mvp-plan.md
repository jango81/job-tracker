# MVP plan: frontend

Last updated: 2026-12-29

This plan covers the frontend of the Job Tracker MVP: phases 11–20, built in `apps/web` from the [UI design](https://claude.ai/code/artifact/efb3a684-b53b-4065-aad2-53194a261130). The backend phases 0–12 are in [apps/api/docs/mvp-plan.md](../../api/docs/mvp-plan.md). The API is the source of truth for data, limits and validation: where the design differs from it, the items below follow the API. The phase rules (one branch per phase, tracking progress) are the same as in the backend plan.

## Phase order

| #   | Phase                               | Branch                           | Done |
| --- | ----------------------------------- | -------------------------------- | ---- |
| 11  | Web skeleton and CI                 | `chore/web-setup`                | ✅   |
| 12  | Theme tokens and UI kit             | `feature/web-ui-kit`             | ✅   |
| 13  | API client and authentication       | `feature/web-auth`               | ✅   |
| 14  | E2E tests with Playwright           | `test/web-e2e`                   | ✅   |
| 15  | Board view                          | `feature/web-board`              | ✅   |
| 16  | Drag and drop with optimistic moves | `feature/web-board-dnd`          | ✅   |
| 17  | Application form                    | `feature/web-application-form`   | ✅   |
| 18  | Application detail                  | `feature/web-application-detail` | ✅   |
| 19  | Contacts page                       | `feature/web-contacts-page`      | ✅   |
| 20  | Frontend documentation              | `docs/frontend`                  | ✅   |

On the frontend the same rule holds: the board and moving cards come first, the contacts page last.

## Screens

The design is implemented in `apps/web`; phase 11 replaces the default Vite + React template. Each screen is designed in light and dark, desktop (1440 px) and mobile (390 px):

| Screen              | What it shows                                                                                                                                                                      |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign in / sign up   | Two-pane page (product pitch + form), `Sign in` / `Create account` tabs, inline error alert                                                                                        |
| Board               | Sidebar (Board, Contacts, disabled "Soon" items), search, next-step filter chips, stage columns with counts, cards with a next-step chip and contact count, error toast with Retry |
| Empty board         | "Start your search" empty state with an `Add application` button                                                                                                                   |
| Application detail  | Header with stage selector, Edit and More actions; Next step card (Reschedule, Mark done); Vacancy; Notes (inline edit); Status history; Recruiter contacts (inline add); AI slot  |
| Create / edit form  | Company, role, vacancy link, stage (create only), next step and date, notes; inline errors with an error summary; autofill from the link (create only, 17.7)                       |
| Contacts            | Searchable list of contacts with a detail panel                                                                                                                                    |
| Components & states | Status badge, date chip, card and column states, contact item, timeline, form field, buttons, toast                                                                                |

On mobile the board shows one stage at a time (stage tabs), each card is moved with its `Move` button instead of drag and drop (the desktop cards have the button too), and `New` is a floating action button.

## Frontend conventions

Contracts shared by the frontend phases. General frontend rules (architecture, accessibility, security, tests, layout, copy) live in [`.claude/agents/frontend-developer.md`](../../../.claude/agents/frontend-developer.md). Every frontend phase runs `fsd-reviewer` in parallel with `code-reviewer` (workflow 1a in `CLAUDE.md`).

- **Routes:** `/login`, `/` (board), `/applications/new`, `/applications/:id`, `/applications/:id/edit`, `/contacts`. Every route except `/login` requires a session.
- **Data:** TanStack Query only, no global store. Query keys: `['board']`, `['application', id]`, `['application', id, 'history']`, `['contacts']`, `['extraction-availability']` (17.7), `['me']`.
- **Tasks:** a phase is split into tasks (`N.k`). A task is one checkpoint: tick its items and commit them on their own, with their tests.

## 11. Web skeleton and CI

**Branch:** `chore/web-setup`. Workflow 6 (dependency changes): `frontend-developer`, then `security-reviewer`; `devops-engineer` for the CI job.

### 11.1 Template removal and TypeScript setup

- [x] Remove the Vite template (`App.css`, demo assets, counter).
- [x] TypeScript strict mode, the `@/` path alias, `test` and type check scripts (formatting is covered by the root Prettier scripts); the Makefile and turbo targets include the web app.

### 11.2 Dependencies

- [x] Add dependencies in the phase that first imports them. This phase adds `@tanstack/react-query` and `react-router`; dev: `vitest`, `@testing-library/react`, `@testing-library/dom`, `@testing-library/jest-dom`, `jsdom`, `msw` (v2, matching the Vitest peer range), `steiger`, `@feature-sliced/steiger-plugin`. Later: `radix-ui`, `lucide-react` and `@testing-library/user-event` (phase 12), `axios` and `zod` (phase 13), `react-hook-form` and `@hookform/resolvers` (task 13.4, the first form), `@dnd-kit/core` and `@dnd-kit/sortable` (phase 16).

### 11.3 Dev proxy

- [x] Vite dev proxy: `/api` → the api. The browser sees one origin, so the `SameSite=Strict` refresh cookie (`Path=/api/v1/auth`) works without CORS credentials.

### 11.4 Folder structure and router

- [x] Folder structure: a light [Feature-Sliced Design](https://feature-sliced.design) with the layers `app`, `pages`, `widgets`, `features`, `entities`, `shared` (no `processes`). A layer is created together with its first slice (this phase creates `app` and `pages`), and segments are named by purpose (`app/query`, not `app/providers`), as Steiger checks. Rules: a layer imports only from the layers below it; slices of one layer do not import each other; every slice exposes a public API (`index.ts`) and nothing imports its internals; code starts inside its page and moves to `features` or `entities` only when a second place needs it or it is a separate user action. Planned slices:

  | Layer      | Slices                                                                                                                                                 |
  | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | `app`      | segments: `query` (QueryClient), `router`, global styles and theme tokens                                                                              |
  | `pages`    | `login`, `board`, `application-detail`, `application-form`, `contacts`, `not-found`                                                                    |
  | `widgets`  | `app-shell` (sidebar, mobile top bar). The board (columns, sortable card wrappers, DnD context) stays in `pages/board` until a second page needs it    |
  | `features` | `auth`, `move-application`                                                                                                                             |
  | `entities` | `application` (types, queries, `ApplicationCard`, the contact schema and the contact list, status labels and tones), `session` (access token, `useMe`) |
  | `shared`   | `api` (axios instance, refresh and retry, `ProblemDetails`), `ui` (`Button`, `FormField`, Radix wrappers, `DateChip`, `StatusBadge`), `lib`            |

- Note (slices in the page): `delete-application` and `reschedule-next-step` stay in `pages/application-detail` (`model`, `ui`) while the detail page is their only consumer, and so does the status history card (`ui`). Move the first two to `features`, and the card to `widgets`, when a second place needs them (the same rule as the code-placement rule of the frontend agent). Contacts are the same (18.8): there is no `manage-contacts` or `contact` slice. The contact schema, requests and limits are in `entities/application`, and the card, the form and the hooks are in `pages/application-detail`. Phase 19 keeps the contact schema and the contact list query in `entities/application`: there is no separate `contact` entity. Board filters (`pages/board/model`) and notes editing (`pages/application-detail`, `NotesCard` and `use-save-notes.ts`) are page-local too: only their own page uses them, so there is no `board-filters` or `edit-notes` feature. The not-found page (`pages/not-found`) is a page of its own, outside the app shell.

- [x] Router with the routes above and placeholder pages; a `QueryClientProvider`.

### 11.5 CI

- [x] CI: no separate web job; the workspace-wide jobs run the web lint, [Steiger](https://github.com/feature-sliced/steiger) (the FSD layer and import rules), format check, type check, tests and `build` through turbo (closes the open item in phase 3).

## 12. Theme tokens and UI kit

**Branch:** `feature/web-ui-kit`. `frontend-developer`, then `code-reviewer`. Built from the "Components & states" artboard.

### 12.1 UI library

- [x] UI library: [Radix UI Primitives](https://www.radix-ui.com/primitives) (`radix-ui`) for behavior and accessibility, styled with CSS Modules on the theme tokens; [Lucide](https://lucide.dev) (`lucide-react`) for icons. Radix is headless, so it keeps the design's own look and tokens, and it covers the hard parts: `Dialog` (reschedule, delete confirmation, the mobile stage picker sheet), `Select` (stage), `DropdownMenu` (More actions), `Tabs` (sign in / create account), `Toast` (move rollback).

### 12.2 Theme tokens and typography

- [x] Theme tokens as CSS variables on `:root` and `[data-theme="dark"]`, values from the design:

  | Token          | Light     | Dark      |
  | -------------- | --------- | --------- |
  | `bg`           | `#F5F6F8` | `#0F1216` |
  | `surface`      | `#FFFFFF` | `#171B21` |
  | `surface2`     | `#EEF0F3` | `#1E232A` |
  | `border`       | `#E1E4E9` | `#2B323C` |
  | `borderStrong` | `#C3C9D2` | `#465060` |
  | `text`         | `#14171C` | `#E8EBF0` |
  | `muted`        | `#596170` | `#9BA4B1` |
  | `accent`       | `#2F5BD3` | `#8AABFF` |
  | `accentFg`     | `#FFFFFF` | `#0F1216` |
  | `accentSoft`   | `#E7EDFC` | `#1C2742` |
  | `danger`       | `#B42318` | `#FF9B8F` |
  | `dangerSoft`   | `#FDECEA` | `#3A1D1B` |
  | `warn`         | `#8A5300` | `#F2C36B` |
  | `warnSoft`     | `#FFF1D6` | `#382A12` |

  Stage dots: Applied `#64748B` / `#94A3B8`, Screening `#2F5BD3` / `#8AABFF`, Interview `#7A4FD1` / `#B79CFF`, Offer `#1E7A46` / `#7AD6A1`, Rejected `#A0A6AF` / `#6B7380`. Wishlist uses its own teal, `#0F766E` / `#5EEAD4`, which passes 3:1 on `bg`, `surface` and `surface2` in both themes. Rejected stays below 3:1 in the light theme (design value kept); its dot always sits next to the stage name.

- [x] Inter font; base sizes from the design (14 px body, 13 px labels, 12 px chips).

### 12.3 Theme switch

- [x] Theme switch: the logic (`useTheme` in `shared/lib/theme`, a no-flash inline script in `index.html`) and the `ThemeToggle` component (`shared/ui`). Follows `prefers-color-scheme` by default; the user's choice is kept in `localStorage` (wrapped in `try`/`catch`). Placing it in the sidebar is part of phase 15.

### 12.4 Shared components

- [x] Components: `Button` (primary, secondary, ghost, danger, disabled), `FormField` (label, error, `aria-invalid`, `aria-describedby`), `StatusBadge`, `DateChip`, and styled wrappers over the Radix `Dialog`, `Select`, `DropdownMenu`, `Tabs` and `Toast`.

### 12.5 Next-step tone

- [x] Next-step tone as a pure function `getNextStepTone(nextStepAt, now)`: `overdue` (before today), `soon` (today to +2 days), `later`, `none` (no date). The date label: "Overdue · Nov 6", "Today", "Tomorrow", "Wed, Nov 11" (within a week), "Nov 18", "No next step". Unit tests for every boundary, including midnight and time zones.

## 13. API client and authentication

**Branch:** `feature/web-auth`. Workflow 1a; `security-reviewer` is required (auth). The tasks below share one branch and run in order. Each task is a checkpoint: it is reviewed and committed on its own, and its tests are part of it.

### 13.1 Axios instance and transport

- [x] Dependency: `axios`.
- [x] One axios instance in `@/shared/api` with `baseURL: '/api/v1'`. A request interceptor adds `Authorization: Bearer` from memory.
- [x] A response interceptor turns `application/problem+json` errors into a typed `ProblemDetails` error (the `errors` array carries validation details; the schema is in 13.2).
- [x] Query functions pass TanStack Query's `signal` to axios, so cancelled queries abort their requests.
- [x] Tests: the bearer header is added from memory, a problem response becomes a `ProblemDetails` error, a cancelled signal aborts the request.

### 13.2 Response contracts with zod

- [x] Dependency: `zod` (v4).
- [x] Every response is parsed with a zod schema before it reaches the cache; TypeScript types are inferred with `z.infer`, not written by hand. Schemas live in the `api` segment of the owning entity (`ProblemDetails` in `@/shared/api`) and strip unknown keys, so an additive API change does not break the client.
- [x] `ProblemDetails` error bodies are parsed with their own zod schema in the same way.
- [x] A response that does not match is a contract error: it is logged with the endpoint and the zod issues (no response data) and shown as a generic error (`ContractError` from `@/shared/api`; the generic message itself is shown by the root `errorElement` in 13.5).
- [x] Tests: a valid response is parsed, unknown keys are stripped, a mismatch raises a contract error and the log has no response body.

### 13.3 Token refresh and session bootstrap

- [x] On a `401` the response interceptor calls `POST /auth/refresh` once (single flight: parallel requests wait for the same refresh) and retries the original request once; the credential endpoints (`/auth/login`, `/auth/register`, `/auth/refresh`, `/auth/logout`) are never retried. A refused refresh clears the session and sends the user to `/login`; a transient refresh failure (network, `429`, `5xx`) keeps the session and starts a short cooldown, so the refresh rate limit is not exhausted. The bearer is sent only to the API base.
- [x] Session bootstrap on page load in `entities/session` (`useMe`): `POST /auth/refresh`, then `GET /auth/me`; a loading state until it settles.
- [x] Tests: refresh and retry, single flight for parallel requests, no retry on the credential endpoints, a failed refresh clears the session and redirects to `/login`.

### 13.4 Sign in and sign up page

- [x] Sign in / sign up page: tabs; email and password fields. No `Name` field, because the API has no display name: the sidebar shows the email and its first letter as the avatar. The password hint is "At least 8 characters" (the API rule). No "Forgot password?", "Continue with email link" or Terms and Privacy line, because password reset is out of scope.
- [x] Errors: inline alert "Email or password is incorrect."; `409` on register as a field error; `429` as "Too many attempts".
- [x] After sign-in: store the token and write the `['me']` cache through a `startSession(queryClient, user)` in `entities/session` (the query key stays private to the slice), then return to `location.state.from` only when it is a same-app path; otherwise go to the board. Validate the state shape at runtime, use only its `pathname`, `search` and `hash` with `navigate()`, accept a path that starts with a single `/` (not `//` or `/\`), and never return to `/login`.
- [x] Tests: the auth page states (tabs, validation hint, each error case).

### 13.5 Logout, route guard and fallback routes

- [x] Logout from the sidebar user block (`POST /auth/logout`, then `endSession` from `entities/session`; the mutation lives in `features/auth`). The `login`, `register` and `logout` requests now live in `pages/login/api` (one consumer in 13.4); move them down into `features/auth/api` instead of copying them, so the page and the sidebar share one copy. A refresh still in flight must not restore the token after logout (e.g. a session epoch in the token store that `endSession` bumps and the refresh checks).
- [x] The `errorElement` and any error reporting never serialize an `AxiosError` or its `config` (it carries the bearer): log only status, method and route.
- [x] Route guard: every route except `/login` requires a session; without one the user is sent to `/login` with the current location in `state.from`. A signed-in user who opens `/login` is sent to the same validated return target as after sign-in (`getReturnTarget`, else the board), without touching the session or the refresh cookie.
- [x] A root `errorElement` with a friendly message and a link back to the board (it also catches a failed lazy page chunk), and a `*` not-found route.
- [x] Tests: the route guard redirects to `/login`, a signed-in user on `/login` is redirected away with no auth request, an unknown path shows the not-found page, logout clears the session and the query cache.

### 13.6 Cross-tab refresh lock

- [x] Serialize `POST /auth/refresh` across tabs with the Web Locks API (`navigator.locks.request`), with a no-lock fallback. Before this, two tabs refreshing at the same moment raced on the rotated cookie and the losing tab was signed out.
- [x] Tests: the refresh runs inside the lock; without `navigator.locks` it still refreshes.
- [x] `POST /auth/logout` runs inside the same lock, so no other tab rotates the cookie during a logout. An aborted lock wait sends nothing; any other refusal of the lock falls back to no lock with a warning.

### 13.7 Request timeouts

- [x] The axios instance had no timeout, so a hanging request kept a form busy forever (e.g. the best-effort `POST /auth/logout` after a failed account load kept the sign-in button and tabs locked). Add a default request timeout (15 s) and a shorter one (3 s) for the best-effort logout; a timeout surfaces as the generic connection error. The client uses axios's `fetch` adapter, whose timeout runs on its own timer, so tests can drive it with fake timers.
- [x] Tests: a request that never answers fails with the connection error after the timeout (fake timers).

### 13.8 Session changes across tabs

- [x] The session epoch is per tab: after tab A signed out and signed in as another user, tab B's next refresh stored the new user's token while B still showed the first user's data. Publish sign-in and sign-out (with the user id) to other tabs over a `BroadcastChannel` and end the session in a tab whose user no longer matches. On every refresh (with or without `BroadcastChannel`), compare the `sub` of the new access token with the user of the tab's token session and refuse a token of another user; this replaces the `/auth/me` round trip first planned.
- [x] Tests: a sign-out or a sign-in as another user in one tab ends the session in another tab; a refresh is never stored for a different user.

## 14. E2E tests with Playwright

**Branch:** `test/web-e2e`. `frontend-developer` writes the setup and specs, `devops-engineer` adds the CI job, then `code-reviewer` + `security-reviewer` (CI and dependencies).

End-to-end tests run the real app in a browser: web, api, PostgreSQL and Redis, with no mocks. They guard the main user flows on every pull request; each later frontend phase adds specs for its own flows.

### 14.1 Playwright setup

- [x] `@playwright/test` (pinned) in its own package, `apps/e2e`; specs in `apps/e2e/specs/` (outside `apps/web`, because the suite tests both apps). Two projects: `desktop` (Chromium, 1440×960) and `mobile` (Chromium, 390×844, touch). Firefox and WebKit are out of scope for the MVP.

### 14.2 Test stack and global setup

- [x] The stack under test uses its own database (`job_tracker_web_e2e`, not the api e2e suite's `job_tracker_e2e`, which that suite truncates) and Redis DB 2 (dev uses 0, the api e2e suite 1). `webServer` starts the built api on port 3100 and `vite preview` (with the same `/api` proxy, pointed at the api by `API_PROXY_TARGET`) on port 4173, both on `localhost`. The api `webServer` command creates the database if it is missing and runs the migrations before it starts the api; a global setup cannot do this, because Playwright starts `webServer` before `globalSetup`. Details: [e2e.md](../../e2e/docs/e2e.md).

### 14.3 Isolation and rate limits

- [x] Isolation: every test gets its own user from a fixture that registers through `page.request`. It shares the browser context's cookies, so the app restores the session from the refresh cookie on the first page load. Test data is created through the API with helpers, not through the UI, unless the UI is what the test checks. Tests do not depend on each other and run in parallel.
- [x] Rate limits: register and login allow 5 requests per minute per IP, which a suite with one user per test exceeds. The fixture clears the e2e Redis (today it holds only throttler counters) before each test; a test that checks the `429` message makes its own attempts after the reset. The API's limits are not changed for tests. `workers: 2` is fixed so that workers × the most calls of a route in one test stays within its limit (at most 3 page loads, so 3 refresh calls, per test). The `429` spec runs in its own `rate-limit` project, which depends on `desktop` and `mobile` and so runs last.

### 14.4 Conventions and failure artifacts

- [x] Selectors by role, label and text (`getByRole`, `getByLabel`, `getByText`); a `data-testid` only where an element has no accessible name. No fixed waits (`waitForTimeout`); rely on auto-waiting assertions.
- [x] Failure artifacts: trace on the first retry, screenshot and video on failure. `retries: 2` in CI, `0` locally. `playwright-report/` and `test-results/` are git-ignored.

### 14.5 Auth specs

- [x] First specs (auth): sign up lands on the board (phase 15 checks the empty state); sign in; a wrong password shows the alert; the session survives a reload (the refresh cookie round trip through the `fetch` adapter, see 13.7); logout returns to `/login` and the next reload stays signed out; protected routes redirect there; a sign-out in one page of a browser context sends the other page to `/login` (13.8).

### 14.6 Commands

- [x] Commands: `make e2e` (starts infra, runs the suite) and `make e2e-ui` (Playwright UI mode); a turbo `test:e2e` task for `apps/e2e`.

### 14.7 CI job

- [x] CI: a `web-e2e` job with PostgreSQL and Redis containers set up like the api e2e job, Playwright's Chromium installed with system dependencies (browser cache keyed by the Playwright version), the api and web builds, the suite, and the HTML report uploaded as an artifact on failure.

## 15. Board view

**Branch:** `feature/web-board`. `frontend-developer`, then `code-reviewer`.

### 15.1 App shell

- [x] App shell: sidebar (Board, Contacts, disabled "Vacancy match" and "Interview prep" with a "Soon" badge, user block, theme switch) on desktop; top bar on mobile. It replaces the stopgap header in `app/router/components/RequireSession.tsx` (13.5): move the user block (`SessionUser` from `entities/session`, `SignOutButton` from `features/auth`) into a `widgets/app-shell` widget.
  - The shell is a pathless layout route under `RequireSession`; the not-found page stays outside it. The mobile top bar has the logo, the name and an "Open menu" button; the page title stays in the page.
  - The mobile menu is a right-hand sheet (Radix Dialog through `shared/ui` `SideSheet`), mounted only while open. It shows the account (first letter of the email, the email, "Close menu"), the Board and Contacts tiles with the two "Soon" rows, the Appearance choice (Light, Dark, Auto), the "Settings" and "Help & feedback" rows as disabled "Soon" rows, and Sign out (the same `useLogout` as the sidebar). It closes on Escape, on a press on the scrim, on a swipe right past 90 px, after a navigation (focus goes to `main`) and when the viewport reaches 768 px. Focus returns to the menu button otherwise.
  - The Appearance choice is `system` (nothing stored, the system preference decides), `light` or `dark`; `useTheme` exposes it with `setChoice`, and the sidebar theme switch stays in step.
  - The "n applications" / "n people" sublabels need board data: they are done with 15.2. The "This week" card moves to 15.5, where its overdue and due-soon tally is settled with the filter chips.

### 15.2 Board data and header

- [x] `GET /board` via `useQuery(['board'])`. Header: "Board" and "{n} active applications" (all except `rejected`). The mobile menu tiles show the sublabels "{n} applications" (all, rejected included) and "{n} people" (the contacts of all cards), with "No applications yet" and "No contacts yet" at zero.

### 15.3 Stage columns

- [x] Six columns in status order: Wishlist first (its own teal), then Applied → Rejected. `StageColumn` (in `pages/board`): colored dot, name, count, a `+` link to the form with that stage preselected, and the empty state "No applications in {stage}". Counts in column headers stay unfiltered. The cards are `ApplicationCard`s (15.4).
- [x] Tests: columns and counts.

### 15.4 Application cards

- [x] `ApplicationCard`: initials avatar, company, role, `DateChip`, contact count with an `aria-label`; the whole card links to the detail page. `entities/application` maps a status to a `StatusBadge` tone (the shared `StatusBadge` knows only tones, not statuses). An empty stage column shows a dashed panel (a `SquarePlus` icon, "No applications in {stage}", "Drag a card here, or add one.") instead of the plain text.

### 15.5 Search and filters

- [x] Search (company or role) and filter chips (All, Overdue, Due in 2 days, with counts), on the client over the `GET /board` data; API search stays out of scope.
  - Rejected applications never count as overdue or due soon; every other stage does, Wishlist and Offer included. A rejected application with a date shows the plain date ("Nov 6"). "Due in 2 days" is the `soon` tone: today, tomorrow and the day after, by local calendar day.
  - "All" counts every application, rejected ones included. The chip counts ignore the search text; the column counts stay unfiltered.
  - The search is trimmed and matched case-insensitively against `company + ' ' + role`; whitespace only means no search. The matcher is shared with the mobile search.
  - The filters live in the URL: `?q=` and `?filter=overdue|soon`. An unknown filter value means All. The URL is written with `replace`. Typing keeps the text in state, so no character is lost. A navigation that is not a replace (a link to the board, Back) reads the URL again. The return path to sign-in leaves out `q`, so the next user to sign in on the tab does not land on the previous user's search; the other parameters stay.
  - Nothing matches: "No applications match “{q}”", "Check the spelling or clear the filters." and a "Clear filters" button; a chip alone says "No applications match this filter". After clearing, focus moves to the All chip. A column with cards hidden by the filter says "No matches".
- [x] "This week" card in the mobile menu: its overdue and due-soon tally must match the filter chips above; the rules, such as whether rejected cards count, are settled here.
  - The card uses the same count as the chips, with the time of the last board load, so the two always agree. Its pills read "{n} overdue" and "{n} due soon"; a zero count has no pill, and the card is hidden when both are zero or there is no board.
- [x] Tests: filters and search.
- [x] Mobile search: a `Search` button in the top bar, before the menu button, opens a full-screen layer (in `widgets/app-shell`, Radix Dialog through `shared/ui` `FullScreenDialog`) that grows from the button. It searches the applications over the board data: the text is trimmed and matched case-insensitively against company and role, and the matches are marked. Results link to the application page; with nothing to show, "No results for …" or "No applications match this filter" appears, and loading or a failed board load have their own text.
  - Quick filters Overdue, Due soon and Interview show their counts over the whole board. A picked filter becomes a token in the field; Backspace in an empty field removes it. Overdue and Due soon use the card tones, so a rejected application never counts or matches. The layer has its own state, not the board's URL filters.
  - Recent searches: up to five, newest first, with no repeats that differ only in case. They are saved on Enter in `sessionStorage` under a key with the user id, read with zod, and ignored when storage is blocked or holds another value. Another user's list is never shown. The lists are removed when the session ends (sign-out, a session that ended in another tab, expiry) and when another user signs in on the tab, and a reload by the same user keeps them.
  - It closes on Cancel, Escape, a navigation (focus goes to `main`) and when the viewport reaches 768 px (then focus goes to `main`, as the button is hidden); otherwise focus returns to the search button. Reduced motion turns off the reveal and the stagger.

### 15.6 Empty board

- [x] Empty board: "Start your search" with `Add application`; the copy says that a new application starts in Applied. No "Import from CSV" (the API has no import).
  - The board is empty when no stage holds an application. A board with only rejected applications is not empty; it reads "0 active applications" and keeps the search and the chips.
  - On an empty board the search and the chips are hidden, the six stage columns stay, and the subtitle reads "No applications yet". A `?q=` or `?filter=` in the URL still shows this state, not "No matches". The link goes to `/applications/new`.
- [x] Desktop header "New application" button (in the design, next to the heading), built along with `Add application`. It is in the board header in every state and hidden below 768 px.
- [x] Tests: empty states.

### 15.7 Mobile layout

- [x] Mobile: stage tabs with counts (horizontal scroll), one column of cards, the column empty state, the floating `New` button.
  - Below 768px the board shows the stage tabs (`StageTabs`) instead of the columns, chosen with `useIsDesktop()`. The two layouts are never both rendered, so the drag and drop of phase 16 goes on the desktop branch only.
  - The open stage is in the URL as `?stage=`, written with `replace`. A missing or unknown value means Applied, and Applied is left out of the URL. The desktop board ignores the parameter but keeps it.
  - Touch swipe: a horizontal swipe on the stage panel (touch only) moves to the next stage on a swipe to the left and the previous one on a swipe to the right, with the same `replace` write. It needs at least 50 px and 1.5 times the vertical movement, starts outside 24 px of either screen edge, is ignored while pinch-zoomed, and a second finger that lands on the panel drops it. It does nothing past the first or last stage, where the content only follows the finger at a quarter of the distance. While the touch moves sideways the content follows the finger; a release that does not swipe, a cancelled touch or a second finger moves it back to rest. A stage that a chip or the search hides is still shown, with "No matches", not skipped. The tabs are still the non-gesture way.
  - Tab counts are unfiltered, like the column counts. A stage whose cards a chip or the search hides shows "No matches"; with no match in any stage, NoMatches replaces the tabs and the panel, as on desktop.
  - On the empty board the tabs stay with zero counts, and the panel holds only the start panel.
  - The floating `New` button (named "New application") opens the form in the open stage (`?stage=`), and follows a tab change. It shows with data and after a failed first load; it is hidden while loading and on the empty board. The page has bottom padding so no card or panel sits under it.
  - The empty-stage hint on mobile is "Use Move on a card to bring it here." (16.6); the desktop column keeps "Drag a card here, or add one.".
  - The live region says "{n} applications match" on mobile, because only one stage is on screen.
  - When the open stage shows "No matches" and other stages have matches, the panel names them in status order: "Matches in Screening." or "Matches in Applied, Screening and Interview.". Mobile only; the desktop columns keep the plain "No matches".
- [x] Tests: mobile tabs.

### 15.8 Loading and error states

- [x] Loading skeleton and an error state with a retry button.
  - The skeleton shows only on the first load, with no data and no failure. It has the shape of the board for the layout in use (chips, six columns on desktop; chips, tabs and one column on mobile) and a placeholder under the title. Its status text "Loading your board…" is visually hidden. The pulse runs only without `prefers-reduced-motion`. A background refetch over data shows no loading status.
  - A failed first load shows "We could not load your board" with "Check your connection and try again." and a Try again button. A retry keeps the panel: the button shows its spinner and ignores clicks. A paused load (offline) shows the error, not an endless skeleton, with "You are offline. The board loads when you reconnect." as its text; pressing Try again without a connection switches to the same text. Once a failure has been shown, it stays until the board has data (`getQueryLoadState` in `shared/lib`, kept by the page): TanStack Query clears the error and the paused state when a load runs again, so a load that goes offline, comes back and reloads keeps the panel, the busy button and its focus. A second failure is announced again. When the board arrives after a retry that had the focus, the heading takes it, but only if the focus was really lost with the button; focus the user moved elsewhere is left alone. Returning to a board that failed to load shows the error with the busy button while the new load runs. The floating New button stays through a retry.
  - A failed background refetch with data stays silent. A failed query is logged once, after its last retry: `error` without data, `warn` with data on screen. Contract breaks, ended sessions and 4xx answers are not logged by the query cache; the log holds the query name and the error summary only.

### 15.9 E2E

- [x] E2E: a new user sees the empty board; applications created through the API appear in their columns with the right next-step chips; search and filters narrow the cards; on mobile the stage tabs switch columns.

## 16. Drag and drop with optimistic moves

**Branch:** `feature/web-board-dnd`. `planner` first (the core interaction), then `frontend-developer`, `code-reviewer`.

### 16.1 Dependencies and sensors

- [x] Dependencies: `@dnd-kit/core` and `@dnd-kit/sortable` (peers accepting React 19).
  - `@dnd-kit/sortable` is used for the cards only; the stages are plain droppables with the status as their id, and a card's droppable id is its UUID.
- [x] dnd kit with mouse and touch sensors; screen reader announcements for pick up, move and drop.
  - Sensors: `MouseSensor` with a 5 px distance, so a click still opens the card; `TouchSensor` with a 250 ms delay and 5 px tolerance, so a swipe still scrolls. There is no `PointerSensor`, because it takes touches too.
  - No keyboard drag, on purpose: it needs its own arrow-key targets, page scrolling and cancel rules, which is too much for what it gives. Moving a card without a pointer is the job of the `Move` button (16.6), on desktop too. Enter opens the card link; Escape cancels a mouse drag.
  - Collision: the stage under the pointer, then the card whose slot the pointer is at (16.2). A card wins over its stage. On another stage's card the drop lands before that card, except in the lower half of its last card, which is the end slot.
  - Announcements: the texts of `move-announcements.ts` (picked up, over, not over a stage, dropped, stays, not moved, cancelled). Positions count the visible cards, so a filtered board reads its own positions. The default dnd kit instructions are emptied, because they explain a keyboard drag.
  - Positions while filtered: the announcements and the drop index count the visible cards. The real `position` (sent by 16.4) follows from the visible card under the drop, as in `docs/position-algorithm.md`: a card dropped on a visible card takes that card's real index in the full column (within one stage, the card takes the index of the card it is over, after it when moving down and before it when moving up; into another stage, it lands before that card, except in the lower half of that stage's last visible card, which is the end slot). In another stage, the end slot (below its last visible card) takes the number of cards in the full column, so it lands after every card of that stage, hidden ones included. In its own stage, below the last visible card, the card takes the real index of that last visible card, so hidden cards below it stay below: with [A, B, C] and C hidden, dropping A below B gives [B, A, C].
  - The whole card is the drag handle; the link keeps its href and is the first tab stop of the card. The drag listeners sit on the list item, with no role of its own. A mouse or touch drag stops the click that the release leaves behind (`drag-click-guard.ts`) for 50 ms after the release, so the link is not followed; a new press cancels that guard at once. Clicks without a pointer (`detail` 0, from Enter or assistive technology) always pass, so a guard that never saw its release cannot block them.
  - The drag copy in the overlay is inert and hidden from assistive technology. Its lifted look is described in 16.3.
  - The `Move` button (16.6) sits next to the link and does not start a drag, so the card has two tab stops: the link, then `Move`.
  - All stages have the same height: the board fills the window (at least 320 px for the stages), and each stage scrolls its own cards under a fixed header. This replaces the 520 px minimum height of the design. The space under the last card is part of the stage's drop area; an empty stage is a real drop area too. The drop slot is looked up in the visible part of the list only (`stageListId` in `collision-detection.ts`), so a card scrolled under the header is never the target, and dnd kit scrolls the list when a card is held near its edge.
  - A drop is saved since 16.4.
  - The mobile stage tabs have no drag and drop; the `Move` button (16.6) is how a card moves there.
- [x] Tests: the movement rules and mouse dragging.
  - The model is unit-tested (drop target, collision, announcements, click guard). `BoardPage.dnd.test.tsx` covers the mouse paths on the desktop board, with the layout stubbed from the DOM (`test/board-layout.ts`). For touch, only the pick-up after the 250 ms hold is tested (16.6), not the dragging.

### 16.2 Sortable cards and drop position

- [x] Cards are sortable inside a column and droppable across columns; the drop index becomes `position` in `PATCH /applications/:id/move` (the request itself is sent in 16.4).
- [x] Tests: a move inside one column.
  - The dragged card leaves the list: its item is invisible (`opacity: 0`, so its link keeps the focus) and only the overlay copy shows. Over its own stage the gap marks the drop slot; over another stage or outside all stages the cards below it slide up and close the gap.
  - The cards make room inside the stage of the dragged card only, by transform, without animation under `prefers-reduced-motion`. Another stage shows an insertion line before the card the pointer is over, or after the last card at its end slot; the line is drawn in 16.3.
  - The slot follows the pointer's height (`getCardIdAtY`, used by the collision detection), so `over.id` is the single source for the announcements, the room the cards make and the drop. The header means the first slot on screen. In another stage, a gap means the card below it, and the lower half of the last card and the space under it mean the end slot: a stage whose cards fill it has only its padding there, after scrolling to its end. In its own stage, a gap means the neighbor closer to the slot the card started from, and below the last card means the last slot.
  - `getCardMove` (`pages/board/model/card-move.ts`) computes the real `position` of a drop on the full board; 16.4 sends it.
  - `ApplicationCard` is wrapped in `memo`. Profiled with the React Profiler on a production build, 100 cards (40 in one stage), 4x CPU slowdown: without it the cards were 50 to 62% of the commit time and the p95 commit was 75 ms over a long stage and 71 ms across stages; with it no card renders during those drags and the p95 is 22 and 16 ms. Picking up and dropping a card still has a p95 of 58 ms (97 ms before), and that time is not spent in the cards.

### 16.3 Drag overlay and drop visuals

- [x] `DragOverlay`: the lifted copy with an accent border, a large shadow and a 2° tilt; the target column gets the `accentSoft` background and an accent outline.
  - Fixed: the desktop `BoardSkeleton` columns had no 520 px minimum height, so a short board jumped in height when it loaded. Since the stages share one height, the skeleton columns fill the page the same way. Before that, the skeleton column got the stage column's `min-height` and the Stages region's bottom padding; the mobile skeleton uses other blocks and is unchanged.
  - Fixed: a stage scrolled out of the visible part of the Stages region could be hit by a pointer drag, because the detector took any stage whose rect held the pointer, and the region clips its stages. The region is now a droppable (`StagesRegion`, id `stages-region`); the detector returns no collision unless the pointer is inside it. The region is never a collision, and no stage or card has its id.
  - Fixed: during a mouse drag a sideways wheel did not scroll the Stages region, because dnd kit's fixed overlay wrapper took the pointer. The overlay now has `pointer-events: none` (`BoardColumns.module.css`); the drop is still computed from the pointer position. While a card is dragged the region shows the grabbing cursor (`data-dragging`) and its links take no pointer events, so the cards get no hover lift and a release does not land on a link. The click guard is unchanged.
  - Manual check still open: the wheel over the region during a mouse drag, and touch dragging with the overlay in front. jsdom has no wheel scrolling or layout, so no test proves either.
  - The insertion line: in a stage the card did not come from, the item the pointer is over gets `data-insert="before"` (a 2 px accent line in the gap above it, centered on `--card-gap`), and the last item gets `data-insert="after"` when the pointer is over the end slot. It is an absolutely positioned pseudo-element on the list item, so it takes no layout space and the measured rects do not move; a 52 px slot block would shift the cards and move the rects that choose the slot. The line is a border, so it shows in forced colors, and it is not animated. An empty stage shows only its highlight.
  - The overlay copy is the card with `lifted`: an accent border, `--shadow-drag` and a static 2° tilt, set on the card and not on the inert wrapper that dnd kit measures. The tilt is not animated, so it stays under reduced motion. There is no drop animation (`dropAnimation={null}`): the optimistic move of 16.4 places the card at once.
  - The target stage has `data-drop-target` (accent-soft background, 2 px dashed accent outline inside the edge). It is derived in each `StageColumn` from the `over` of its own droppable with `isOverStage`: the stage's id or one of its cards, so the card under the pointer, which the collision puts first, still marks its stage. The stage the card came from is marked too while the card is over it, because a drop there reorders it. The tint is faint in both themes, so the outline carries the state. Between stages, and after a drop or Escape, no stage is marked.

### 16.4 Optimistic move mutation

- [x] `useMoveApplication`: `onMutate` cancels `['board']` queries and moves the card locally (same renumbering as the API); `onError` puts the card back and shows the toast "Couldn't move {company}. The save to {to} failed, so it's back in {from}." with Retry and Dismiss. When the application was deleted meanwhile (`application-not-found`), the toast says it no longer exists, with no Retry, and the stage is written back unless the reload answers not found (18.1). `onSettled` invalidates `['board']`.
  - The new order is in the same commit as the drop. Two things are needed: `onMutate` writes the cache without awaiting `cancelQueries`, and the hook renders its caller in the same batch, because TanStack Query notifies its observers a moment later. Without either, React commits the old order first, with the transforms already removed. So the hook is called in `BoardPage`, next to `useBoard`.
  - Only the failed card goes back, not a snapshot of the whole board: a snapshot would also undo the moves of other cards that are still being saved. When a newer move of the same card is waiting, the failed one shows no toast and hands its start over, so if the newer one fails too, the card goes back to its last saved place. After several failures the order inside a stage can be off until the board loads again.
  - Moves share a mutation scope: each shows at once, and the requests go out one by one in the order of the drops. Only the last move loads the board again.
  - A failed reorder inside one stage says "The new order wasn't saved, so it's back in its old place."
  - The toast closes after 8 s, like every error toast. The design keeps it until it is dismissed, but the toast lives above the router, so a company name could stay on screen after a sign-out.
  - Offline, a move fails at once (`networkMode: 'always'`). The default would hold the request until the connection returns, and a reload would lose it.
  - A move whose session has ended changes nothing: no rollback, no toast, no board load, and Retry does nothing.
  - Retry in an old toast does nothing once the same card has been moved again, so it cannot undo the newer move.
  - A drop that keeps the card in its place sends no request.
  - The hook lives in `features/move-application`, shared by the board and the detail page (18.2).
- [x] Tests: optimistic update, rollback on an API error, retry.
  - Manual check still open: that the cards do not slide back after a drop. jsdom has no layout, so the tests prove only the order in the commit.

### 16.5 Pending and rollback card states

- [x] Pending card: 80% opacity. A rolled-back card gets a red border that fades after 2 s.
  - There is no "Saving…" label, unlike the design: next to the date chip and the contact count it does not fit one line of a desktop stage, so most drops would make the card grow and push the cards below it.
  - `useMoveApplication` returns `move` and `moveStates` (card id to `saving` or `rolled-back`). Saving comes from `useMutationState`, so a move that waits for an earlier one counts too. The mark of a rolled-back card lives in `useRolledBackCards`, one timer per card; a new move or Retry removes it at once.
  - The state is set as `data-move-state` on the card's root element, which holds the link and the `Move` button of 16.6. On mobile that root is the card's frame, so the red border goes around the frame and the `Move` strip too, and a saving card dims only the link part, so the strip stays at full strength. The copy in the drag overlay shows neither.
  - The fade is the border transition of the frame (of the card on desktop), so with reduced motion the border goes away at once.
  - While a card is dimmed, its muted text and date chip are below 4.5:1 in the light theme (computed, 3.6 to 4.2:1). Accepted, because it lasts only as long as the save.
  - Leaving the board during a save loses the red border of a failure; the toast still shows.
- [x] Tests: saving from the drop to the answer, a failed save, Retry, queued moves and the 2 s.

### 16.6 Move button and stage picker

- [x] The `Move` button on a card, on mobile and on desktop, opens a stage picker and moves the card to the end of the chosen stage through the same mutation.
  - Placement: the button sits next to the card link, not inside it, and its press never starts a drag (the mouse and touch presses are stopped before dnd kit sees them). It has an accessible name with the company ("Move {company} to another stage"). On desktop it is a button on the card, always in the tab order. On mobile it is a 48 px strip at the right edge of the card's frame, with the link on the left. The icon is Lucide `ArrowLeftRight`; the design draws its own glyph, a deviation kept for now.
  - The picker is a `Dialog` (`StagePicker`, `pages/board/ui`): centred on desktop, a bottom sheet below 768 px. Its title is "Move {company}" and its description says the card goes to the end of the stage. It lists the six stages in status order. The current stage carries "Current" and is `aria-disabled` rather than disabled, so it stays focusable and the row can say why it does nothing.
  - Choosing a stage closes the picker and moves the card to the end of that stage. The position is the number of cards in that column on the full board (`getMoveToStageEnd`), hidden cards included. The move does not reorder cards inside a column; that stays with drag and drop.
  - The picker keeps only the card id. Its card and its stage are read from the board on every render, so a refetch that moves the card keeps the picker open and moves "Current" to the new stage. If the card leaves the board, the picker closes and stays closed when the card comes back.
  - Focus when the picker opens: the first stage that is not current. When it closes, the focus goes back to the card's `Move` button, or on mobile to the selected stage tab, or to the heading.
  - Focus rule for a card that changes column or a layout change (`use-stage-picker.ts`): the card whose `Move` button had the focus is remembered. When a board change or a layout change takes that button away and leaves the focus on the page body, the focus goes to the same card's `Move` button in its new place, else to the selected tab, else to the heading. A focus the user moved elsewhere stays. The rule runs after every render of the board, so it also covers the layout crossing 768 px. It does not fight the dialog: the dialog holds the focus while open, and `returnFocus` uses the same fallbacks. The memory is cleared by any focus elsewhere, by any Tab key and by any pointer press. A press that leaves the focus where it is (a swipe on touch, for example) also clears it; this is accepted, so a card that loses its `Move` button after such a press is not restored.
  - Announcement: a move from the picker sets "Moved {company} to the end of {stage}." in a polite live region. The text is emptied when a picker opens, so the same move is announced again. After a failed save the text stays, because the error toast reports the failure; this is accepted.
  - Empty stage on mobile: "Use Move on a card to bring it here." (15.7). Desktop keeps "Drag a card here, or add one.".
  - Manual checks still open: long company names in the picker title and on the card; the tilt of a lifted card; a touch long press on a card; the bottom sheet on a short screen; the screen reader order of the link and the `Move` button.
- [x] Tests: move a card with the `Move` button from the keyboard on desktop; the picker on both layouts, the current stage and the position; the focus after the picker closes, after a failed save, after a card changes column (including a refetch with the focus lost on the page) and after the layout changes; the live region and its reset; a press on `Move` does not start a drag, with mouse and touch.

### 16.7 E2E

- [x] E2E: drag a card to another column and reload, and it stays there; reorder inside a column; on desktop move a card with the `Move` button, using only the keyboard; with the `move` request routed to a `500` the card returns to its column and the toast's Retry moves it again; on mobile the `Move` stage picker.
  - The tests are in `apps/e2e/specs/board-move.spec.ts`, described in `apps/e2e/docs/e2e.md`.
  - The failed-move test holds the board load that follows the `500`, so only the local rollback can put the card back.
  - Not covered by e2e, so still manual checks: touch dragging, and the wheel during a drag (16.3).

## 17. Application form

**Branch:** `feature/web-application-form`. `frontend-developer`, then `code-reviewer` + `security-reviewer` (user-supplied links and free text).

### 17.1 Dependencies and shared form

- [x] Dependencies: `react-hook-form` and `@hookform/resolvers` (v5, the line that supports zod 4). Added in task 13.4.
- [x] One form for create (`/applications/new`, title "New application", button `Add to board`) and edit (`/applications/:id/edit`, "Edit application", `Save changes`). Full page on desktop and mobile, with Close and Cancel.
  - Note: the form page stays inside the app shell (sidebar on desktop, the mobile top bar), so it has no brand and no second `main`. Desktop shows the title, the required-fields note, a Close icon and a Cancel button; mobile shows Cancel and the centered title, with no Close. Close and Cancel go to the board: a new application returns to its `?stage=` (plain `/` for Applied), an edit returns to the board on the application's stage once the application has loaded (17.2; until then it returns to `/`). Tests: `pages/application-form/ui/ApplicationFormPage.test.tsx`, `pages/application-form/model/form-stage.test.ts`. The submit button and the fields come in 17.2.
  - Note (sticky action bar): on create and edit the action bar sticks to the bottom of the window. On desktop it holds Cancel and the submit button; on mobile only the submit button, because Cancel is in the page header, which is not sticky. A focus handler in `ui/ApplicationForm.tsx` scrolls a focused field clear of the bar and of the mobile top bar, using the scroll margins in `ui/ApplicationForm.module.css`. It skips a focus caused by a press, so the page does not move between press and release and the click is not lost (see 17.6). Returning to the tab or window does not scroll the page back to the field that was active. Tests: `apps/e2e/specs/application-form.spec.ts` (the bars and a press), `pages/application-form/ui/ApplicationForm.test.tsx` (focus scrolling, the return to the window).

### 17.2 Fields and stage

- [x] The form reads the `stage` search param (set by the `+` link of a board column), validates it against the six stages and falls back to Applied when it is missing or unknown.
- [x] Fields: Company \*, Role \*, Vacancy link, Next step, Next step date and optional time (no time means start of day, shown as the date only; no end time), Notes (at most 10000 characters). Stage is shown on create only: a `Select` that defaults to `Applied` and is sent explicitly, because the API's `POST` defaults to `wishlist`. On edit the stage changes from the detail page or the board, since `PATCH` never changes the status.
- [x] No contacts fieldset: contacts are managed on the detail page only, which avoids a multi-request save with partial failures.
  - Note: the edit form (`/applications/:id/edit`) loads the application first. A non-UUID id is not found without a request; a missing application shows "Application not found" with Back to board; another failure shows "We could not load this application" with Try again. Close and Cancel go to the board on the application's stage. The save is `PATCH` without `status`; the save alerts are described in 17.4.
  - Note (midnight, D6): the API has no "has time" flag, so a next step without a time is stored as local midnight. A next step at local 00:00 reads back as the date only, so a deliberate 00:00 shows no time (accepted). Edge case: in a zone whose DST starts at local midnight (for example America/Santiago), that midnight does not exist; the browser gives 01:00, so a date-only next step on that day is stored at 01:00 and reads back with that time. Documented, not handled.
  - Note (notes counter): the Notes field shows a live count of the characters left out of 10000, or how many are over the limit, as the `FormField` hint; it counts code points, like the validation. There is no native `maxLength`, so pasted text is never cut and the validation stays the guard (`ui/NotesField.tsx`, `model/notes-counter.ts`).
  - Note (D1 boundary): the save invalidates `['board']` and, on edit, `['application', id]`. The navigation after the save and the create and edit flow tests are described in 17.5.
  - Edge case (DST, not handled): in a zone whose DST starts at 02:00 (a spring-forward gap), a time inside the gap, such as 02:30, does not exist. The browser gives 03:30 and the next step is saved at 03:30. The time is kept on purpose: the 17.3 rules check the time only as a time of day, so they accept it.
  - Follow-up for 17.3 (both done in 17.3): (a) the mapping turns a time without a date into `nextStepAt: null`; the form now asks for a date instead. (b) The mapping also turns a malformed date (for example `2026-02-31` or a half-typed date) into `nextStepAt: null`, which on edit would clear a saved next step; the form now rejects such a date before submit, so it never reaches the mapping.
  - Tests: `pages/application-form/model/application-form-values.test.ts`, `entities/application/model/application-load.test.ts`, `pages/application-form/ui/ApplicationForm.test.tsx` (create), `pages/application-form/ui/EditApplicationLoader.test.tsx` (edit), `entities/application/api/use-application.test.tsx`, `shared/lib/date-input/date-input.test.ts`.

### 17.3 Validation

- [x] The form is built with react-hook-form and `zodResolver`. The zod schema mirrors the API: company and role required, at most 200 characters; link optional, absolute `http`/`https`, at most 2048; notes at most 10000. Errors are shown after the first submit (`mode: 'onSubmit'`, then `reValidateMode: 'onChange'`), inline and in the summary "{n} fields need attention"; focus moves to the first invalid field.
- [x] Tests: validation.
  - Note (rules): they mirror the API, including rules not named above: next step at most 200 characters, no user name or password in the link, and no hidden control or bidirectional characters in any text field (notes may have tabs and line breaks). The limits and text patterns are in `entities/application/config` (`application-limits.ts`, `text-patterns.ts`); the rules and messages are in `pages/application-form/model/application-form.schema.ts`, except the link rule, which is `webLinkProblem` in `entities/application/model/web-link-field.ts`, shared with the contact form (18.8).
  - Note (link): the link is checked with patterns, not `z.url()`, which disagrees with the API validator in both directions: it accepts links the API refuses (a space inside, a user name) and refuses some the API accepts (a malformed `xn--` host). The form also refuses a link without slashes after the scheme (`https:example.com`), which the API validator accepts but the database constraint would refuse, and a link with extra slashes or a backslash before the path, because browsers read it as another host. The patterns do not check the host, so a host the API refuses, such as `http://localhost`, passes the client and gets the API's `400` (mapped to the field in 17.4).
  - Note (date and time): a time without a date is reported on the date field. Impossible and half-typed values are rejected. A half-typed native input reports `''` with `validity.badInput`, so `model/application-form-resolver.ts` passes a malformed value to the schema instead. After the first submit, a change or blur of the date or the time re-checks both (a blur skips a field with a server error, see 17.4, and does not re-check at all when the focus moves into the form footer, see 17.6).
  - Note (summary): the summary and the save alert are at the top of the form. The summary wins over a plain save alert; only the mixed alert of 17.4 shows together with it, above it. On desktop they are inside the card; the design has the summary above the card. Unlike the design, the summary has no `role="alert"`, because each field announces its own message. An invalid submit clears the last save error.
  - Note (tests): jsdom always reports `badInput` as false, so the tests stub it with `test/bad-input.ts`; the check in a real browser is in 17.6.
  - Tests: `pages/application-form/model/application-form.schema.test.ts`, `ui/ApplicationForm.test.tsx` (messages, focus, date and time, summary), `ui/EditApplicationLoader.test.tsx` (a half-typed date sends no `PATCH`).

### 17.4 Server error mapping

- [x] Server `400` errors are mapped to fields by their JSON Pointer with `setError`; anything else becomes a form-level alert.
- [x] Tests: server error mapping.
  - Note (mapping): a pointer goes to the field of the same name, except `#/nextStepAt`, which goes to the date, and `#/status`, which goes to Stage on create and matches no field on edit. The messages are the form's own, because the server `detail` contains internal property names. Focus moves to the first invalid field in form order. The mapping is in `pages/application-form/model/application-save-errors.ts`.
  - Note (alerts): a `404` on edit, a `429` and a network failure have their own messages; any other failure shows "We could not save the application. Try again.", also a `400` with no matched pointer. When only some pointers match, the field errors and a mixed alert ("Some details could not be accepted. Check the form and try again.") show together, and that alert stays until the next submit.
  - Note (next step date): a server error on the date survives a blur without an edit and clears when the date or the time is edited.
  - Note (logging): unmatched pointers are logged as a count only, never the pointers or their details. Network, unknown and `5xx` failures are logged once per request. Other `4xx` answers, contract errors (the parser already logs them) and the end of the session are not logged here.
  - Accepted: the fields stay editable while a save is pending, so an edited field can get the error of the submitted value. It clears on the next edit of that field or the next submit.
  - Tests: `pages/application-form/model/application-save-errors.test.ts` (mapping, alerts, logging), `ui/ApplicationForm.server-errors.test.tsx` (create and edit forms).

### 17.5 Save and navigation

- [x] On success: invalidate `['board']` (and `['application', id]` on edit) and go to the detail page.
- [x] Tests: create and edit flows.
  - Note (navigation): the form goes to `/applications/:id`; on create the id comes from the API's answer. It replaces its own history entry, so Back does not return to a submitted form.
  - Note (invalidation): the invalidations are started, not awaited, so a slow refetch does not delay the navigation. On edit the `PATCH` answer is first merged into the cached detail, only when it is cached. The refetch is aborted when the form unmounts, so without the merge a reopened edit form would start from the old values and the next save would revert the first one. The merge keeps fields the answer does not have, such as the contacts of section 18.
  - Note (submit lock): the submit button stays busy after the success until the detail page, a lazy route, replaces the form. A second click or Enter in that time cannot create a duplicate.
  - Note (leaving): a user who leaves with Cancel while the save is pending stays on the board. This also holds while the page they chose is still loading: the form does not navigate when another navigation is in progress. The save still completes and updates the caches.
  - Tests: `pages/application-form/ui/ApplicationForm.save-navigation.test.tsx` (create and edit flows, Back, the reopened edit form, submit lock, leaving while saving, also while the chosen page loads), `model/use-save-application.test.tsx` (the merge into the cached detail, and no write when it is not cached), `ui/ApplicationForm.test.tsx` (one request for a second click while saving).

### 17.6 E2E

- [x] E2E: create an application and find it on the board; required-field and link errors; edit it and see the change on the detail page; a half-typed next step date in a real browser is rejected and does not clear the saved next step.
- [x] Manual check (found by reading the code, not reproduced): after a failed submit on a half-typed date, clear the date and click the submit button directly. The blur re-check removes the summary, which may move the button before the click lands, so a second click could be needed. If it reproduces, skip the blur re-check when the focus moves to the submit button.
  - Note (edit): the edit test checks the saved change on the detail page and on the board (the detail page part was added in 18.10).
  - Note (lost click): the problem was reproduced in Chromium. Between mouse down and mouse up the footer moved up about 106 px on desktop and about 25 px on mobile, so the click was lost and no save was sent. The desktop Cancel link lost its click the same way.
  - Note (fix): a blur of the date or the time skips the re-check when the focus moves into the form footer (the submit button or the desktop Cancel). Submit validates everything anyway.
  - Known limit (inferred, not tested in Safari): Safari does not focus a button on click, so the re-check still runs there and the click can still be lost. The e2e suite runs Chromium only.
  - Not measured: Cancel on mobile. It is in the header, above the summary.
  - Tests: `apps/e2e/specs/application-form.spec.ts`; `pages/application-form/ui/ApplicationForm.test.tsx` (the summary stays while the mouse is held on the submit button or on Cancel, and the click lands).

### 17.7 Autofill from the vacancy link

Added after the MVP, on `feature/web-vacancy-autofill`. The API, its decisions and limits are in [vacancy-extraction.md](../../api/docs/vacancy-extraction.md), the design in the ["Job Tracker" artifact](https://claude.ai/artifact/WbmNCAtntjzMo5S6YBD6XH) (`project/Autofill.dc.html` and `project/AutofillSpec.dc.html`).

- [x] Create form only. `useExtractionAvailability` reads `['extraction-availability']` on every visit. When autofill is on, the link field comes first, with the Autofill button and the attempts left. When it is `disabled` or the availability cannot be read, the form is the one of 17.2. The edit form never asks.
- [x] Autofill fills Company, Role and Notes, never replaces typed text and saves nothing. The logic is in `pages/application-form/model/use-vacancy-autofill.ts` and `autofill-draft.ts`; the link field is `ui/VacancyLinkField.tsx`.
  - Note (differs from the design):
    - The counter has no skeleton: nothing is shown until the availability is known.
    - Role is a growing textarea only when autofill is on. Enter does nothing there, and a pasted line break becomes a space.
    - "Use this" and "Keep mine" move the focus to the field, and Undo moves it to the Autofill button, because the pressed button disappears. In the design the focus does not move.
    - Undo also restores the fields that the last run cleared, unless the user has edited them since.
    - Empty Notes get no "Not found" tag.
  - Note (submit while loading): a valid submit cancels the request. An invalid one does not, so the answer can still fill the fields.
  - Note (failed run after a successful one): the error block is shown together with the earlier "Filled in" notice, so Undo stays available.
  - Note (shortened notes, API flag `notesShortened`): when the answer has `notesShortened: true`, the notice ends with "Some details didn’t fit in Notes. Check the vacancy page for the rest." (`NOTES_SHORTENED_TEXT` in `model/autofill-copy.ts`). It is part of the same announcement, shows with filled notes and with offered notes, and goes away with Undo or with a new successful autofill. Taking an offered shortened value ("Use this") shows the sentence again, once, after an Undo. A missing flag reads as `false`, so an older API still works. Editing Notes or "Keep mine" leaves the notice as it is, as it does for the other fields.
  - Tests: `pages/application-form/ui/ApplicationForm.autofill.test.tsx`, `model/autofill-draft.test.ts`, `model/autofill-failure.test.ts`, `model/reset-time.test.ts`, `entities/application/api/vacancy-extraction.requests.test.ts`, `apps/e2e/specs/vacancy-autofill.spec.ts`.

## 18. Application detail

**Branch:** `feature/web-application-detail`. `planner` first (many parts), then `frontend-developer`, `code-reviewer` + `security-reviewer` (links, free text).

### 18.1 Data and not-found page

- [x] `useQuery(['application', id])` and `useQuery(['application', id, 'history'])`; a "not found" page for `404 application-not-found`.
  - Note (deleted application): a `404 application-not-found` on a refetch keeps the page at not found, even with the application cached, and it stays so until a load succeeds: a later failed refetch does not bring the deleted application back. A failed move writes its stage back, except into a query that answered not found: no optimistic or rollback write turns the not-found query into a success. Try again that ends in not found moves the focus to the heading when the focus was lost with the button.
  - Note: both queries run in parallel. The application decides the page; the history adds "Applied {date}" to the subtitle (the first entry into `applied`, in local time) and fills its own card (18.7), so while it loads or has failed the subtitle is the company alone. A non-UUID id is not found without a request. A `404 application-not-found` on a background refetch shows not found even with the application still cached (the edit form keeps its form instead); any other failed refetch keeps the page. Try again refetches the application, and the history too if it failed; when the application arrives, focus moves to the heading. The load states are shared with the edit form in `entities/application` (`useApplicationLoad`, `ApplicationLoadError`, `ApplicationNotFound`). Tests: `pages/application-detail/ui/ApplicationDetailPage.test.tsx`, `pages/application-detail/model/applied-date.test.ts`, `entities/application/api/use-application-history.test.tsx`.

### 18.2 Header and stage change

- [x] Header: back link to the board, initials, role, `StatusBadge`, "{company} · Applied {date}" (the date is the first history entry into `applied`; omitted if there is none); a stage `Select` that moves the card to the end of the chosen column (`move`); `Edit`.
  - Note (stage select): the select is named "Stage", and the word is a decorative prefix of the shared `Select`. Choosing another stage calls the shared move hook (`features/move-application`) with `END_OF_STAGE_POSITION` (2147483647, the API maximum; the API clamps a position past the end, so the card lands last). Choosing the current stage sends nothing. The select stays enabled while a change is saved, so quick changes queue in the hook and the focus stays on the select.
  - Note (cache): the badge, the select value and the back link follow the cached application, so they change at once and go back on a failed save. The failure toast with Retry comes from the hook; there is no success toast. No history entry is added to the cache; "Applied {date}" appears after the first move into Applied, once the history has reloaded.
  - Note (announcement): a polite live region announces "Moved {company} to the end of {stage}.", as the board picker does. A press on the select clears the last announcement, so the same change is announced again. After a failed save the text stays, as on the board.
  - Note (header without the history): the company alone is the subtitle while the history loads or has failed. The header does not wait for the history.
  - Note (deleted application): a move that fails because the application was deleted shows the toast "This application no longer exists." with no Retry, and the stage is written back. The header then turns into not found when the reload answers not found, and keeps the stage of the saved application when the reload fails. The board card still goes back until the board loads without it.
  - Note (mobile): the native `<select>`, the hidden badge and the "Application" title row came in 18.9.
  - Tests: `pages/application-detail/ui/ApplicationDetailPage.test.tsx` (stage change), `pages/application-detail/ui/ApplicationHeader.test.tsx`, `shared/ui/Select/Select.test.tsx` (prefix).

### 18.3 More actions and delete

- [x] A More actions `DropdownMenu` with `Delete` and a confirmation dialog.
  - Note (behavior): More actions is a 44 px icon button in the header. Its `Delete` item opens the dialog "Delete this application?", which names the role and the company. The delete is not optimistic (an approved exception to the optimistic rule): while it runs or waits, `Delete` is busy and a status text says "Deleting…" (a live region that stays mounted in the footer, visually hidden, so only its text changes); the lock that refuses a close is synchronous (the hook's `requested` ref, read by `isBusy()` in the one close path of More actions), because the observer's `locked` value follows a task later, and an Escape or a click in the same task as Delete closed the dialog in a real browser; Cancel is `aria-disabled` (still focusable) and Escape, the close button and a click outside do nothing, so a second press sends nothing. A failure (a network error, `429`, or any other error but `404 application-not-found`) keeps the dialog open with an alert, and Delete can be pressed again; the alert clears when the new try starts. A `404 application-not-found` counts as deleted. After a success the dialog stays locked until the page is left, as the form does after a save. The delete is sent even when the browser is offline (`networkMode: 'always'`), so an offline delete fails at once with the network text.
  - Note (after a delete): the card leaves the cached board at once, and the board is loaded again after the last application write. If the page is still shown, it replaces its own history entry with the board of the stage the application was in (so Back does not return to it) and shows the toast "Deleted {company}."; if the user has already left, the page only updates the cache. A delete that succeeds while another page for the same application is open turns that page into not found. The detail and the history are removed from the cache when the page leaves, so they are not loaded again (that would be not found), and a page opened later for the application shows not found. Focus goes to the `main` element (`focusMainContent` of `widgets/app-shell`) after a delete, and back to the More actions button when the dialog is cancelled.
  - Note (queued moves): the delete waits in the application write scope, so a stage move made before it is saved first and shows no failure. The delete reads the stage the application is in when it succeeds. A failed delete reloads the board and the application, because a stage move that settled while the delete was pending did not reload them; the dialog keeps its alert while the reload runs.
  - Note (not found): not found is hidden only while the application is on screen. While a delete is pending, or has succeeded on the page that made it, a reload of the application or of a queued move that answers not found does not replace the application. With no application on screen (nothing cached), not found shows at once, so a page opened during a pending delete never waits for a placeholder that will not come.
  - Note (session): a delete answered after the session ended shows nothing. The API client rejects such an answer (`SessionEndedError`), so a test reaches only the outcome (no navigation, toast, board change or alert); the hook's own epoch check is a second line that no test reaches.
  - Note (logging): a network failure, a `5xx` answer or any other unexpected error is logged once as `application delete failed` with its error name, status and path only, never the company or the role.
  - Note (accepted limits): an older history entry of the same application is still reachable with Back and shows not found. If the user leaves while a delete is pending and it then fails, the card stays on the board and the failure is only logged.
  - Note (menu focus): the menu hands the focus to the dialog (`onCloseAutoFocus` of the shared `DropdownMenu`), so the menu does not return it to its trigger on the way to the dialog. When the dialog closes, the focus goes back to the More actions button; when that button is gone (the page left, or a failed delete's reload found the application gone), the focus goes to the page content (`focusMainContent`), never to the body.
  - Tests: `pages/application-detail/ui/ApplicationDetailPage.delete.test.tsx` (landing on the board without the card, the held reloads, Back, 404, 429, network, 5xx and the retry, two presses, the dialog guards and the locked state (also a close in the same task as Delete, with native calls in one act), a not-found reload after a failed delete with focus on main, a page opened during a pending delete with nothing cached, the queued move, a failed delete after a waiting move, leaving while pending, reopening the application, StrictMode, focus, offline, the session), `pages/application-detail/model/request-failure.test.ts` (messages and logging policy), `entities/application/api/application.requests.test.ts` (the DELETE path), `shared/ui/DropdownMenu/DropdownMenu.test.tsx` (close focus), `shared/ui/Button/Button.test.tsx` (a caller `aria-disabled` is kept), `pages/application-detail/ui/DeleteApplicationDialog.test.tsx` (no body while idle, one status region that changes its text, the alert in its own body).
- [x] Tests: deleting the application, and landing on the board without it.

### 18.4 Next step card and reschedule

- [x] Next step card: calendar tile, label, date and time, and the tone chip ("In 2 days", "Tomorrow", "Overdue"); no end time and no meeting line. `Reschedule` opens a dialog with quick picks (Tomorrow, next Friday, next Monday) and a date and optional time input; it sends `PATCH` only, with no reason and no history entry. `Mark done` sends `PATCH` with `nextStepAt: null` and `nextStepLabel: null`. Without a next step the card offers "Add next step".
  - Note (card, this step): the card is `NextStepCard` in `pages/application-detail/ui`, under the header. It shows the states of the approved design: no next step ("No next step" and the "Add next step" button); a label without a date ("No date set", no chip); a date with or without a label (calendar tile, date line, chip). The chip is "Overdue", "Today", "Tomorrow" or "In {n} days", by calendar days at any distance (`formatNextStepCountdown`); the tone is `getNextStepTone`. A rejected application shows the neutral plain date, as on the board, and the board keeps its own labels. The date line is "Wednesday, Nov 11 · 14:00": no time at local midnight, and the year only when it is not the current one (`formatNextStepDateLine`). The tile is decorative. There is no end time and no meeting line.
  - Note (reference time): the chip and the date line use the time of the last load or write of the application (`dataUpdatedAt`), not a clock read during render, as the board does.
  - Note (Mark done): `useSaveNextStep` (`pages/application-detail/model`) sends `PATCH` with only the given next step fields; Mark done sends exactly `nextStepAt: null` and `nextStepLabel: null`. It is optimistic: the detail and its board card change at once, and the answer is not merged (it can carry a stage a waiting move has changed). It shares the application write scope with the moves and the delete, and only the last write reloads the board and the application. A failure puts back only the fields that save sent, and a stage moved meanwhile stays. Field by field: a field that a later waiting save of the application also sends is handed to the first such save, which then gets the value before the failed save; any other field goes back at once. So a save that clears the label and a later save that sends only the date leave the label back and the date as the later save sent it. The toast "Couldn't save the next step." is shown when at least one field went back; Retry is offered only when no later save is waiting, so it never sends a field a newer save has sent. Retry also checks that it is still the latest save. Two quick saves that both fail return both fields to the values before the first. A `404 application-not-found` shows "This application no longer exists." with no Retry. A save whose session ended changes nothing and shows nothing. Offline, it fails at once. Errors are described and logged through `request-failure.ts`.
  - Note (focus and announcement): Mark done moves the focus to the open button before the Mark done button leaves, and a polite live region says "Next step marked done."; the text is cleared before each action, so a repeated text is announced again.
  - Note (open button): the card has one open button whose text follows the state: "Add next step" with no next step, "Set date" with a label only, and "Reschedule" with a date. Mark done is there while there is a label or a date to clear. The button stays the same element through saves and rollbacks; after Mark done the focus goes to it, and it is also where the focus returns when the dialog closes, by any path.
  - Note (dialog): `NextStepDialog` (`pages/application-detail/ui`) is mounted only while it is open, so each opening starts from the current values, with a fresh "now" for the quick picks. Its title follows the action ("Add next step", "Set next step date", "Reschedule next step"). Its description is the label and the company, "{label} · {company}", or the company alone with no label; its icon is the calendar with a clock (`CalendarClock`) in the shared dialog tile. The date is required ("Choose a date."); the time is optional, and no time is local midnight, as the rest of the app stores it. Past dates are allowed, because a next step can be overdue. A half-typed native date or time gets the usual messages (`readNativeInputValue`). The form is react-hook-form with `zodResolver`; the label is checked with `nextStepLabelSchema`, the date and time with `checkNextStepDateTime`, and the label is shown only for Add next step. Enter submits the form; the submit button sits in the footer through the `form` attribute.
  - Note (quick picks): `quickPicks(now)` (`pages/application-detail/model/quick-picks.ts`) offers Tomorrow, the next Friday and the next Monday, each the first such day strictly after today by local calendar days, so a Friday or a Monday gives the day after the coming one. The labels are "Tomorrow", "Fri, Nov 13" and "Next Mon, Nov 16". A pick that falls on the same day as an earlier one is left out (on a Thursday Tomorrow is Friday, so only Tomorrow and "Next Mon" show). A pick changes only the date, keeps the typed time and clears a date error, and the pick that equals the chosen date is marked with `aria-pressed`.
  - Note (saving): Reschedule and Set date send exactly `{ nextStepAt }`; Add sends `{ nextStepAt, nextStepLabel }`, with a blank label sent as `null` (the API rejects `""`). Set date keeps the label. An unchanged submit closes the dialog without a request, compared with the current values at the time of the submit, so an earlier change that was rolled back is compared with what is shown. A submit closes the dialog at once and runs the optimistic save of the card (the same save as Mark done, see the notes above). A second submit in the same task, such as Enter twice or a double click, sends nothing. Typed values stay when the application changes under the open dialog. The announcement is "Next step moved to {date line}." or "Next step added.", through the same live region as Mark done.
  - Note (label in Edit): the label of an existing next step is also changed in the Edit form (`/applications/:id/edit`), which already has the Next step field; the dialog changes only the date and time, except when a next step is added.
  - Note (accepted limits): `now` of the card and the dialog is the time of the last load or write. On a page left open past midnight, the chip can read "Tomorrow" a day late until the application loads or is written again; the board has the same limit.
  - Note (dialog, design): the "Currently" bar shows the saved date with the short weekday and no end time ("Wed, Nov 11 · 14:00", `formatNextStepShortLine`; the card keeps the long line). The time label is "Time (optional)" with the "(optional)" muted and no hint line; the date is `required` for assistive tech with no visible asterisk. The summary under the fields reads "New time: {date and time}." for Reschedule and "Next step: {date and time}." for Add and Set date. It follows the typed date and time. It is hidden while the date is empty, while the time is half typed (the native input reports `badInput`, read with `readNativeInputValue`), and while the local time does not exist (`chosenNextStepAt`, which also reads the time back, so a time the clocks skip on the same day, such as 02:30 on a spring-forward day, is caught). It is not a live region: the saved value is announced on save. The quick picks are pills.
  - Note (skipped time): Save rejects a time the clocks skip on its date with "That time does not exist on this date, because the clocks change. Choose another time." on the time field, and sends nothing. A new date typed or picked as a quick pick clears that message, so it is not stale; the schema's own messages (a half-typed or impossible time) stay until the time changes. Only the Edit and Add application forms still shift such a time to the next hour (`fromDateTimeInputs`), as `docs/web-ui-kit.md` notes.
  - Note (half-typed time, accepted limit): a change from an empty value to another empty value with `badInput` fires no change event in React, so the summary is not updated for that step. Chromium fired a change for each keystroke in the probe (clearing hid the summary; typing "1" gave 13:00), so this is not seen in practice; accepted.
  - Note (design differences, dialog): the artboard has an End time, a Reason field, a "Start"/"End" pair and a line that the change is added to the status history. None is in the API (only `nextStepAt` and `nextStepLabel`), so none is shown and the summary does not claim a history entry. The pills and the inputs are 44 px high (the artboard has 36 px pills), for touch targets.
  - Note (accepted limits): the Reschedule dialog has no End time, no reason and no status history entry, although the design shows them: the API stores none of them. They are planned in `docs/plans/next-step-reschedule.md`, which needs API changes first. The past-date rule is the same as the form: a date in the past is saved and shows as overdue.
- [x] Tests: reschedule.
  - Tests: `pages/application-detail/model/use-save-next-step.test.tsx` (the optimistic save, the rollback of the sent fields, Retry, the hand-over between two saves, three saves of one field, a save before a stage move, the reads after the last write, the session ending with waiting saves and a waiting delete), `entities/application/model/next-step-fields.test.ts` (the label and the date rules shared with the form), `shared/lib/date-input/native-input.test.ts` (a half-typed native input). Also: `pages/application-detail/model/quick-picks.test.ts` (the picks on a Thursday, a Friday, a Sunday, a Monday, across the month and year end, and across a DST change), `pages/application-detail/model/next-step-form.schema.test.ts` (the date and time rules, the label), `pages/application-detail/ui/NextStepCard.test.tsx` (the open button per state, the dialog title, focus after Mark done), `pages/application-detail/ui/ApplicationDetailPage.next-step.test.tsx` (Reschedule sends only the date and shows it before the answer, a pick keeps the time, no time is local midnight, empty and half-typed dates send nothing, an unchanged submit sends nothing, Add with a blank label, Set date keeps the label, a failed save with Retry, the focus after save, cancel and a failed save, an abandoned edit does not return, one request for a double submit), the live summary (shown on open, typed date, cleared date and time, half-typed time hidden and shown again, skipped time in New York), the skipped time (`apps/web/src/pages/application-detail/ui/ApplicationDetailPage.next-step.test.tsx`: the message and nothing sent; a typed date or a quick pick clears it; a half-typed time message stays on a date change), the labels ("Time (optional)", the date required, the subtitle with and without a label, the short "Currently" line), `pages/application-detail/model/next-step-summary.test.ts` (the instant of a date and time, the midnight, incomplete and impossible inputs, the New York and Nuuk skipped times), `shared/lib/next-step/next-step.test.ts` (the short line).

### 18.5 Vacancy

- [x] Vacancy: the link and "Saved {created_at}". No source, salary or location.
  - Note (card): the card is `VacancyCard` in `pages/application-detail/ui`, under the next step card. The link is shown without its scheme: the host, the path (a lone "/" is dropped), the query and the hash (`formatWebLinkText`); `URL.host` gives an internationalised host as punycode. It is one line that ends with an ellipsis, with the full link as its `title`; it opens in a new tab with `rel="noopener noreferrer"`, and its name ends with "(opens in a new tab)". "Saved {date}" is the creation date in local time without a year (`formatShortDate`, as "Applied {date}" in the header). With no link the card says "No vacancy link saved."; the link is added with Edit in the header.
  - Note (safety): the API accepts only http and https links without a user name or password (`IsWebLink` with `disallow_auth`), and the database check accepts only `http://` or `https://` values. The page checks again with `parseWebLink` (`shared/lib/web-link`): another scheme, a user name or a password, or a value that does not parse is shown as plain text, never as a link.
  - Note (design difference): the date line is "Saved Oct 19", without the colon of the artboard.
  - Tests: `pages/application-detail/ui/VacancyCard.test.tsx` (the link without the scheme as an external link, the heading, the saved date in the local calendar day, a value that is not a web link as plain text, no link), `shared/lib/web-link/web-link.test.ts` (accepted http and https links; rejected `javascript:` in any case or with leading spaces, `data:`, `mailto:`, `ftp:`, relative and bare values, links with credentials; the text without the scheme and a lone slash, the path, query and hash, a punycode host), `pages/application-detail/ui/ApplicationDetailPage.test.tsx` (the vacancy link and the saved date on the page).

### 18.6 Notes editing

- [x] Notes: inline edit with a character counter (limit 10000), Ctrl + Enter saves, Esc cancels.
  - Note (card): `NotesCard` (`pages/application-detail/ui`) shows the notes with `FormattedNotes`, or "No notes yet.". `**label**` is bold and lines that start with `- ` are a list (`parseNotes` in `pages/application-detail/model/notes-format.ts`); line breaks and spaces are kept (`white-space: pre-wrap`), and everything else, such as links, HTML and other markdown, is shown literally. The editor shows the raw text. Its open button reads "Add notes" with no notes and "Edit notes" otherwise; while the editor is open, an "Editing" tag takes its place.
  - Note (editor): `NotesEditor` is a textarea named "Notes" (a visually hidden label, because the `FormField` label is always visible) with the design placeholder, a Cancel and a "Save notes" button. The line under it is "{n} / 10000 · Ctrl + Enter to save · Esc to cancel" (`notesEditorCounter` in `pages/application-detail/model/notes-draft.ts`); characters are code points (`countNotesCharacters`), and the rule is `notesSchema`, both in `entities/application/model/notes-field.ts` and shared with the application form (`model/notes-form.schema.ts` wraps it). Over the limit the line takes the danger tone and a bold weight. There is no native `maxLength`.
  - Note (keys): Ctrl or Cmd + Enter saves, but not with Shift or Alt; Enter and Shift + Enter add a line break; Escape cancels and drops the draft without asking. Keys pressed while an input method is composing text are ignored (`notesEditorKeyAction`).
  - Note (rules): a draft over the limit or with hidden characters sends nothing; the message shows under the textarea, the focus stays in it, and after a failed attempt the draft is checked again on each change. A blank draft is sent as `null`, any other draft exactly as typed (`toNotesValue`). A save that changes nothing, compared with the notes shown at the time of the save (`isNotesUnchanged`), only closes the editor. Two saves in one task (Ctrl + Enter twice, a double click) send one request.
  - Note (draft): the draft lives in react-hook-form, and the editor is mounted per opening, so a reload or a rollback under an open editor keeps the draft. A draft reopened over a save that then fails is sent again, because it differs from the rolled-back notes.
  - Note (saving): `useSaveNotes` (`pages/application-detail/model`) sends `PATCH { notes }`. It and `useSaveNextStep` are built on `useSaveApplicationFields`, each with its own mutation key (`applicationWriteKeys.notes`, `applicationWriteKeys.nextStep`) in the shared application write scope. Save kinds must not share fields, because hand-over and Retry only consider saves of the same key. The board card is written only for the fields it holds (`nextStepAt`, `nextStepLabel`), so a notes save never touches the board.
  - Note (failure): a failure rolls back field by field with the hand-over of 18.4. The toast "Couldn't save the notes." stays until it is dismissed, because its Retry still holds the typed text; a waiting next step save does not take Retry away. A `404 application-not-found` shows "This application no longer exists." with no Retry; a save whose session ended changes nothing; offline it fails at once. A failure is logged as `notes save failed` with the error name, status and path only, never the notes. Only the last write reloads the board and the application.
  - Note (focus and announcement): opening focuses the textarea with the caret at the end; every close (Save, Ctrl + Enter, Cancel, Escape) returns the focus to the open button. A polite live region says "Notes saved." or "Notes cleared."; an unchanged save says nothing.
  - Note (accepted limits): a draft left open is lost when the page is left. The hint says "Ctrl + Enter" on macOS too, where Cmd + Enter also saves. Save without typing after a background reload sends the old draft, by the 18.4 rule (compare with the value shown at the time of the save). The live region keeps "Notes saved." after a rollback, as the next step card does.
  - Note (design differences): the limit is 10000 (the artboard says 2000, the API allows 10000), the text keeps spaces with `pre-wrap` (the artboard uses `pre-line`), and the buttons are 44 px high (40 px on the artboard).
  - E2E: covered in 18.10.
- [x] Tests: notes editing.
  - Tests: `pages/application-detail/ui/ApplicationDetailPage.notes.test.tsx` (saving as typed before the answer, Ctrl + Enter and Cmd + Enter, Enter adds a line break, Escape, an unchanged save, a blank save, the announcement, over the limit with the focus kept, a failed save with Retry, a deleted application, one request for two Ctrl + Enter presses and for a double click, a reopened draft sent again after a rollback, the draft kept through a reload and through a failed save of another field, plain text display), `pages/application-detail/ui/NotesCard.test.tsx` (open button per state, bold labels and list items, no links from markdown, URLs or HTML, the raw markers in the editor, focus and caret on open, Cancel and Escape return the focus, save and clear announcements, an unchanged draft, the counter and its danger state, the error cleared by the next valid edit, the live region), `pages/application-detail/model/use-save-notes.test.tsx` (exactly the notes sent and no notes on the board card, `null` for a clear, rollback and Retry, two failed quick saves, a stage moved meanwhile, a deleted application, offline, the session ending, one reload after the last write, the toast kept until dismissed), `pages/application-detail/model/use-save-application-fields.test.tsx` (the notes written to the detail only, the rollback leaving the board alone, Retry with a waiting save of another kind, no cached detail, the configured toast duration), `pages/application-detail/model/notes-draft.test.ts` (blank to `null`, unchanged checks, the counter at 9999, 10000 and 10001, the key rules with IME composition), `pages/application-detail/model/notes-format.test.ts` (blocks and bold spans, text that stays literal, blank lines around lists, line endings, nothing lost, long input), `entities/application/model/notes-field.test.ts` (the limit in code points, tabs and line breaks, hidden characters, the form counter text), `shared/ui/Toast/Toast.test.tsx` (an infinite duration stays until dismissed).

### 18.7 Status history

- [x] Status history: newest first, the current stage with a filled dot and a "Current" tag. Texts are generated from the transition ("Created in Wishlist", "Moved from Screening to Interview"); entries have no notes.
  - Note (card): the card is `StatusHistoryCard` in `pages/application-detail/ui`, under Recruiter contacts (18.8) in one column and under Notes in two columns (18.9). Each entry shows its generated text (`describeStatusChange`), the date with the year in local time (`formatDateWithYear`) and, for the current entry, the "Current" tag. The list is the API order (oldest first) reversed, not sorted by time.
  - Note (current entry): only the newest entry can be current, and only when its stage is the stage the application has now. So nothing is current while a move is being saved, and a failed move brings the tag back. No optimistic entry is added; the new entry appears when the history has reloaded.
  - Note (load states): a placeholder shows while the history loads. A failed or offline first load shows "Couldn't load the status history." with Try again, which reloads only the history; both stay, with the button busy, during a retry or when the load runs again after a pause (`getHistoryLoadFlags`). A failed reload keeps the cached list, and an empty list says "No status changes yet.". The failure is remembered only while the card is on screen, so a new visit, or a page that recovers from its own load error, starts with the placeholder while the history loads. When the list replaces a focused Try again, the focus moves to the card heading.
  - Note (design differences): there is no separate stage title, and the generated text takes the place of the notes. The year and the "Current" tag show at every width. The dot is the 10px `StageDot`, with `hollow` for the entries that are not current. The tag shape, the text size and the spacing differ slightly.
  - E2E: covered in 18.10.
  - Tests: `pages/application-detail/ui/StatusHistoryCard.test.tsx` (order, text and date, two changes with the same time, the current entry and its dot, the load states, the empty list, the focus after Try again), `pages/application-detail/ui/ApplicationDetailPage.history.test.tsx` (no current entry while a move is saved, a failed move, a failed first load and its retry, a failed reload with a cached list, a reopened page, loads paused offline, a page that recovers before its history), `pages/application-detail/model/history-load-flags.test.ts` (the failure kept through a retry and a pause, and forgotten once there is data), `pages/application-detail/model/status-change-text.test.ts` (creation, a move forward and a move back), `entities/application/ui/StageDot.test.tsx` (filled by default, hollow), `shared/lib/next-step/next-step.test.ts` (the date with the year, by local day).

### 18.8 Recruiter contacts

- [x] Recruiter contacts: list with initials, name and email link; an inline "New contact" form (name, email, phone, profile link, note). No role chips, and email and phone both stay optional; edit and delete.
  - Note (card): `RecruiterContactsCard` (`pages/application-detail/ui`) sits between Notes and Status history in one column, and at the top of the side column in two columns (18.9). Its heading has the count ("Recruiter contacts · 2"), and the rows are in the API order (creation time, then id). A row (`ContactItem`) shows the initials, the name and only the saved fields: email, phone, profile link and note (plain text, `pre-wrap`), with "Edit {name}" and "Delete {name}" icon buttons. With no contacts the card says "No contacts yet.". The contacts come only with `GET /applications/:id` (`applicationDetailSchema`).
  - Note (form): `ContactForm` has one slot at the top of the card, for "New contact" and "Edit contact". While it is open, Add and all row actions are hidden. It keeps the contact it opened on, so a reload changes neither the draft nor the comparison. Add sends every field, with a blank optional one as `null`; edit sends only the changed fields (`toUpdateContactBody`), and an unchanged edit closes with no request and no announcement. While saving, the fields are read-only, Cancel is `aria-disabled` and Escape does nothing. Two submits in one task send one request.
  - Note (optimistic rule): add and edit wait for the server (an approved exception to the optimistic rule), so a failed save keeps the form and the typed text. Delete is optimistic after the dialog "Delete this contact?": the row leaves and the count drops at once.
  - Note (saving): `useSaveContact` and `useDeleteContact` (`pages/application-detail/model`) share the application write scope and the key `applicationWriteKeys.contact`. Each write sets the `contactCount` of the board card to the length of the cached list, not by plus or minus one (`cached-contacts.ts`); with no cached detail nothing is written. Only the last write reloads the board and the application. An edit does not bring back a contact that left the list meanwhile.
  - Note (pending delete): a contact whose delete is pending stays hidden when the list reloads (`usePendingContactDeletes`), and a successful delete takes it out of the cache again, in case a load put it back.
  - Note (failed save): a `400` goes to the fields by pointer, with our own texts and the focus on the first one; other problems show one alert above the buttons (`contact-save-errors.ts`). The `409` on add says "An application can have at most 20 contacts. Delete one to add another."; a `resource-not-found` on edit says "This contact no longer exists.".
  - Note (failed delete): only that contact goes back, in its API order, with the toast "Couldn't delete {name}." and Retry. The toast keeps the 8 s of an error, unlike the notes toast, because it names a person. Retry does nothing in another session or when the contact is no longer listed. A `resource-not-found` counts as deleted; an `application-not-found` shows "This application no longer exists." with no Retry. For both hooks, an answer after the session ended changes nothing, and offline the request fails at once.
  - Note (validation): `contact-form.schema.ts` mirrors the API: name required, at most 200 characters; email 254, phone 50, link 2048, note 2000 (`CONTACT_LIMITS`). The email is checked for the API's allowed characters and a loose `name@company.com` shape; the API decides the rest. The link uses `webLinkProblem`, as the application form does.
  - Note (safe links): `mailtoHref` encodes the address except its `@`, so a `?` or `&` cannot add a header; `telHref` keeps the digits and a leading `+`. The profile link goes through `parseWebLink` and opens in a new tab with `rel="noopener noreferrer"`; any other value is plain text (18.5).
  - Note (limit): at 20 contacts Add stays focusable but is `aria-disabled`, with the hint "Limit of 20 contacts reached.". A pending delete frees its place at once.
  - Note (focus and announcement): the form opens with the focus on Name. When it closes, the focus returns to Add or to the Edit button of the row, or to the card heading when the row is gone; after a save only if the focus was in the form or lost. The dialog opens on Cancel; a cancel returns to the Delete button of the row, a confirm moves to Add. A polite live region says "Added {name}.", "Saved {name}." or "Deleted {name}.". When a reload finds the application gone and the focus was lost with the form, it goes to the page content (`focusMainContent`).
  - Note (logging): `contact save failed` and `contact delete failed` go through `logRequestFailure` (18.3), never with contact data. A save that fails after the user left the page shows nothing.
  - Note (accepted limits): the `POST` is not idempotent, so a retry after a lost answer can add the contact twice. A phone such as "+44 (0)20…" gives a wrong `tel:` number. Each contact write also reloads the history. A draft is lost with Cancel, Escape or leaving the page.
  - Note (design differences): no role chips or role line, a profile link and a note added, the email text is the link, Add is hidden while the form is open, the controls are 44 px high, and the form has one column.
  - E2E: covered in 18.10.
- [x] Tests: adding a contact.
  - Tests: in `pages/application-detail/ui`: `ApplicationDetailPage.add-contact.test.tsx` (the busy form, field errors, 409, 429, retry with the kept text, a double submit, the limit, focus), `ApplicationDetailPage.edit-contact.test.tsx` (only the changed fields, an unchanged edit, a contact gone, the draft kept through a reload), `ApplicationDetailPage.delete-contact.test.tsx` (the row and the count before the answer, rollback in order, Retry, a reload during a delete, offline, the toast time, the dialog), with shared helpers in `apps/web/test/application-contacts.tsx`, and `RecruiterContactsCard.test.tsx` (order, links, plain text). In `pages/application-detail/model`: `use-save-contact.test.tsx` and `use-delete-contact.test.tsx` (the cache, waiting writes, the session, logging), `cached-contacts.test.ts` (order, board count), and `contact-form.schema.test.ts`, `contact-form-values.test.ts`, `contact-save-errors.test.ts`. The link helper tests are in `shared/lib/contact-href/contact-href.test.ts`. In `entities/application/api`: `recruiter-contact.requests.test.ts` (paths, bodies, contract).

### 18.9 Placeholder card and mobile layout

- [x] A "Vacancy match · Coming later" placeholder card.
  - Note (card): `VacancyMatchCard` (`pages/application-detail/ui`) is a placeholder with no actions and no links. It shows the same text at every width.
- [x] Mobile layout: one column, stage as a native `<select>`.
  - Note (columns): from 1200px the page is 1160px wide with two columns: the next step, Vacancy, Notes and Status history on the left, Recruiter contacts and the match card in a 340px side column. Below 1200px it is one column, at most 760px wide. The columns are CSS only, with one DOM tree, so a resize keeps open drafts and dialogs. In one column the match card is moved last with `order`; it has no focusable content, so the tab order still follows the screen.
  - Note (mobile header): below 768px the top row is Back (icon only), "Application" (plain text, not a heading) and Edit. CSS hides the stage badge, because the select shows the stage. More actions stays beside the stage select and keeps its open dialog when the layout changes.
  - Note (native select): `NativeStageSelect` shows only below 768px and with `(pointer: coarse)` (`useHasCoarsePointer`). A closed native select sends each arrow key as a change, and each change here is a saved move with a history entry, so a narrow window with a mouse keeps the Radix list. Its text is 16px, because iOS zooms the page on a smaller control. When the two controls swap, the focus moves to the new one and the announcement stays.
  - Note (fixed on the way): a long vacancy link scrolled the page sideways (from 18.5). The visually hidden "(opens in a new tab)" text was not clipped with the link; its box is now positioned.
  - Note (design differences): the app top bar stays on mobile, More actions is there too, the side column is 340px (300px in the design), the gaps are 16px (20px), the select text is 16px (15px), and the match card has one text for all widths.
  - Note (accepted limits): a touch phone with a hardware keyboard still gets the arrow key behavior of the native select. The focus on Edit is lost when the layout crosses 768px, because Edit changes its place.
  - Not tested: the system picker of a real iOS or Android device. It needs a manual check.
  - Tests: in `pages/application-detail/ui`: `VacancyMatchCard.test.tsx` (the text, no button or link), `ApplicationHeader.test.tsx` (one Edit link and the tab order per layout, the delete dialog kept across 768px), `StageSelect.test.tsx` (which control shows for each width and pointer, the focus and the announcement through a swap, a swap with the list open), `ApplicationDetailPage.stage-touch.test.tsx` (the move, the stage before the answer, a failed save with Retry, the announcement). The columns, the hidden badge and the page width are checked in 18.10.

### 18.10 E2E

- [x] E2E: reschedule the next step and mark it done; edit notes; add, edit and delete a contact; change the stage and see the new history entry; delete the application and land on the board without it.
  - Note (scenarios): seven tests, each on desktop and mobile: reschedule, Mark done, notes, contacts, stage and history, delete, and the layout with a long vacancy link (no sideways scroll, the place of the cards, the badge). Every test but the layout one checks the saved result after a reload. On mobile the stage is chosen in the native select.
  - Note (rate limit): the contacts test loads the page 3 times, the most a test may do (see [e2e.md](../../e2e/docs/e2e.md)).
- [x] E2E: after editing an application, the change is visible on the detail page (moved from 17.6).
  - Note (edit): the test checks the new role on the detail page, again after a reload, and then on the board.
  - Tests: `apps/e2e/specs/application-detail.spec.ts`, `apps/e2e/specs/application-form.spec.ts` (the edit test; the create test also checks the role on the detail page).

## 19. Contacts page

**Branch:** `feature/web-contacts-page`. `frontend-developer`, then `code-reviewer`.

**Depends on** `GET /api/v1/contacts`, which lists all contacts of the user's applications: phase 12 of the [backend plan](../../api/docs/mvp-plan.md).

- Note (writes that change the list): done in this phase. `['contacts']` is invalidated after every write that changes the list, through `reloadContactListAfterWrite` in `entities/application`. It first cancels a load that is running, because a load started before the write could otherwise settle as fresh with the list as it was (without an observer, invalidating joined that load and kept the old list as fresh; with an observer the refetch joined it too, so the list stayed old until the next load). Then it invalidates. It is not gated by other pending writes: a gated reload would be skipped while a notes save waits, and the notes save does not reload contacts itself. The writes are: a contact add, edit or delete (`use-save-contact.ts`, `use-delete-contact.ts`, on settle); an application delete (`use-delete-application.ts`, on success, also when the page was left, and on error); a stage move (`use-move-application.ts`, on settle), since the list shows the stage; and an edit of the company or role (`use-save-application.ts`, edit mode). Create, next step and notes do not change the list and do not invalidate it.
- Note (shared contact code): the link helpers `mailtoHref` and `telHref` moved to `shared/lib/contact-href` (domain-free). Decided in this phase: the contact schema stays in `entities/application/api/recruiter-contact.schema.ts`, the contact list schema is `entities/application/api/contact-list.schema.ts`, and there is no `contact` entity (11.4).
- Note (retry and focus): the first load of the contacts shows its error with Try again, and the error stays while a retry runs, with the busy button and its focus (`getQueryLoadState`, kept by the page, as the board does). When the list arrives after a retry that had the focus, the page heading takes it. The application picker of 19.5 does the same, and its focus goes to the search field, which stays in the dialog.

### 19.1 Contacts list and detail panel

- [x] A read-only list of the user's contacts across applications; a person linked to two applications appears twice. No "Last contact" and no "Log contact". Desktop: header "Contacts" with "{n} people across {m} applications", a table (Name, Company, Application with a stage dot), and a detail panel (email, phone, a "Profile" link, the linked application, the note). No role filter chips.
- [x] Tests: selection (a row shows its detail).
- Note (selection): the selected contact is in the URL (`?contact=<id>`), set by a push, so Back undoes a selection. The name is the link that selects, so the keyboard and screen readers get it too. On desktop (from 1249px, see 19.4) a missing or unknown id shows the first contact without changing the URL; below 1249px the list and the detail are separate screens (19.4), so a contact in the URL replaces the list. The table drops the Company column below 768 px; the detail panel shows the company.
- Note (order and counts): the list is in name order (case ignored, ties by id). `{n}` counts the rows, one per contact and application, and `{m}` counts the distinct applications.

### 19.2 Search

- [x] Search by name, company and email.
  - Note (matcher): `matchesContactQuery` (`entities/application/model/match-contact-query.ts`) matches the name, the company of the application and the email, joined by a space as the board joins company and role, so a match may run from one field into the next. It uses `findMatchRanges`, so the rule is the board's: trimmed, case-insensitive, blank text matches all.
  - Note (page): the search text is in `?q=` and is written with `replace` like the board's (`useContactSearch`); on desktop the selected `?contact=` is kept while typing, and on a narrow screen an edit drops it (19.4); a pick keeps `?q=`. The subtitle counts the whole list; the live region says "{n} contacts shown", and a result with no row says "No contacts match “{q}”" in plain text, with no detail panel. On desktop a selected contact that is not shown gives way to the first shown one, and the URL keeps the id. The sign-in return path leaves out `q` for every page, as for the board.
- [x] Mobile search (15.5) also covers contacts: add contacts to its results and the All / Applications / Contacts tabs. The contacts come from `GET /api/v1/contacts` (backend phase 12).
  - Note (scope): the All / Applications / Contacts switch is a group of toggle buttons (`aria-pressed`, "Search in"), each with its count. The counts cover the whole search and show only while it is active; All has no number while one of the two parts has not loaded. A quick filter concerns applications only, so with one picked no contact shows and the Contacts count is 0. With the Contacts scope and a quick filter, the layer says "Quick filters apply to applications only." both on screen and in the announcement. The announcement follows the scope: "{n} contacts found" or "No contacts match" for Contacts, the applications only for Applications, both for All.
  - Note (results): a contact row links to `/contacts?contact=<id>` (`contactPath`, `entities/application/model/contact-path.ts`). The contacts are listed in name order, as on the contacts page: `sortContacts` (`entities/application/model/sort-contacts.ts`) is shared by both. A failed or pending contacts load has its own message and does not hide the applications; with no retry button, as the layer's application failure has none either. The loading and the no-results texts wait for both parts. The field is named "Search applications and contacts" and the no-results hint reads "Try a company, a role or a contact’s name.", both from the design. With the Applications scope the text is "No applications match “{q}”" with the hint "Try a company or a role.", and with the Contacts scope "No contacts match “{q}”" with "Try a contact’s name, company or email.": the design has only the All copy, so these two are a decision of this phase, to be confirmed (`describeNoResults`, `model/mobile-search/no-results-copy.ts`).
  - Note (load): the contacts are requested only while the layer is open, as the board is.
  - Note (accepted risk): the text in `?q=` may be a person’s name or an email, and it stays in the tab’s browser history after sign-out, as the board search does. It is only what the user typed, never contact data read from the API, and the sign-in return path leaves `q` out, so it is not sent back to the next sign-in.
- [x] Tests: search.
  - Tests: `match-contact-query.test.ts`, `ContactsPage.search.test.tsx`, `contact-search.test.ts`, `contact-path.test.ts` and `return-path.test.ts` (`toReturnTarget`); in the app shell, `MobileSearch.contacts.test.tsx` (scope and counts, links, marks, the quick filter, a failed and a pending contacts load, no request while closed), with the scope and result model in `find-matches.test.ts`, `search-scope.test.ts`, `no-results-copy.test.ts` and `highlight-match.test.ts`.

### 19.3 Empty states

- [x] Empty states: "No contacts match" with "Clear search", and the page empty state.
  - Note (no match): the panel repeats the search text in its title and the field stays above it. "Clear search" empties `?q=` and moves focus to the search field, so a keyboard user stays in the search. On desktop it keeps `?contact=`; on a narrow screen it drops `?contact=` too, as any edit of the search does (see 19.4). The title is a paragraph, not a heading, so no level-2 heading shows while no row is shown.
  - Note (page empty state): with no contact at all, the subtitle and the search field are left out, and the approved panel with "Go to board" is the only content.
- [x] Tests: empty states.
  - Tests: `ContactsPage.search.test.tsx` (the no-match panel, Clear search keeps the selection and focuses the field) and `ContactsPage.test.tsx` (the empty page without subtitle or search).

### 19.4 Mobile list and detail

- [x] Mobile: a list with search; a row opens the contact detail.
  - Note (screens): in section 19, "narrow" means below 1249px (one-pane) and "desktop" means from 1249px (two-pane: the table and a 340px detail panel). The breakpoint belongs to this page (`useIsTwoPane`, `TWO_PANE_QUERY` in `pages/contacts/model/use-is-two-pane.ts`); the app shell still switches at 768px, so from 768px to 1248px the sidebar shows next to one pane. The reason: at tablet widths the sidebar and the panel left the table too little room, and at 831px its text wrapped letter by letter. On a narrow screen the list and the detail are two screens, never stacked, and no first contact is shown in place of a missing one. A contact named in `?contact=` replaces the list; an id that is not shown (unknown, or hidden by the search) shows the list. The app shell stays (the top bar below 768px, the sidebar from 768px), and the page title is kept for screen readers only.
  - Note (back): the back control "Contacts" returns to the list with `?q=` kept and puts focus on the row the user came from. A row link carries `{ fromList: true }` as location state only when it is picked on a narrow screen, where the list is the entry before the detail; so a detail picked from the list pops its history entry and the list is not pushed a second time, and browser Back does the same. A pick on desktop carries no state, so a detail picked there and shown on a narrow screen after a resize replaces its entry with the list, and the control never opens another contact. A detail with no list entry before it (a link, the mobile search) also replaces its entry with the list, so the control never leaves the page.
  - Note (focus): the detail's name takes focus when it opens. The page remembers the last detail it showed on a narrow screen (a ref, not state), and the table focuses that row once, when it mounts after that detail; the id is then cleared. A resize to desktop forgets the id, so a list shown on a later narrow screen never takes focus from the search field the user is typing in. When that contact is not in the list (a refetch dropped it), the page heading takes the focus instead. On a list screen with no row (a no-match), the id is cleared at once and the heading takes the focus, so a later mount (the rows coming back while the user types) or a resize across 1249px does not move focus to the row, and the search field keeps it.
  - Note (search on narrow screens): on a narrow screen an edit of the search text (typing, Clear search) drops `?contact=` from the URL, so a contact that the new text brings back does not replace the list under the user's hands. The text stays in `?q=`. The contact is read in render (`useContactSearch`): while such an edit is not in the URL yet, no contact is selected, so the detail never shows for that commit. On desktop the selection is kept, as in 19.2.
  - Note (scroll and resize): the list's scroll position is not restored, because the app has no scroll restoration pattern yet. The selection and the search live in the URL and the search store, so a resize across 1249px keeps both.
- [x] Tests: narrow screens.
  - Tests: `ContactsPage.mobile.test.tsx` (the screen that shows, an unknown id, a pick and its focus, the back control with browser Back and the history entries, a resize across 1249px, and one pane with the sidebar shown: the list alone, a pick, the back control) and `contact-return.test.ts` (the list-origin state).

### 19.5 Add contact link

- [x] `Add contact` leads to the application it belongs to (contacts are created on the detail page).
  - Note (button): a header button, on desktop and on the narrow list, shown also while the list is empty, loading or failed. It opens the dialog "Choose an application" (the `Dialog` wrapper) with the applications of `useBoard`, in stage order, each with its company, role and stage. The text narrows them with `matchesApplicationQuery`, as the board does. A row links to `/applications/:id`. The detail page has no anchor or URL state that opens its contact form, so the link only opens the page, and that page is not changed.
  - Note (states): loading; a failed load with Try again; no applications yet, with "Add application" to `/applications/new`; no match. The board is requested only while the dialog is open.
  - Note (limit): an application at the contact limit (`CONTACT_LIMITS.maxPerApplication`, 20) is shown as full, with its count and the reason. Its row still links to its page, where a contact can be removed, so it is not a dead end.
  - Note (focus): the search field gets focus when the dialog opens; Escape closes it, and focus returns to the button.
- [x] Tests: add contact.
  - Tests: `AddContactDialog.test.tsx` (the dialog, its states, the link, the full application, Escape and focus, the button on an empty list and on a narrow screen) and `application-picker.test.ts` (the order, the text match, the limit).

### 19.6 E2E

- [x] E2E: contacts from two applications are listed; search narrows the list; a row opens its detail with a link to the application.
  - Note (scope): `apps/e2e/specs/contacts.spec.ts` covers the subtitle and the search, a row and its application link, a stage move made in the app shown on the page without a reload, Add contact, on mobile the pick and back, and a contact found in the mobile search, and at tablet widths the pick and back at 831px and the change of layout between 1249px and 1248px. Both projects run it, with the mobile-only tests skipped on the desktop project and the tablet tests on the mobile project. Data comes from the api helpers `createApplications` and `createContact`.
  - Note (budget): each test loads the page at most twice, within the refresh budget of the e2e config.
- [x] Tests: e2e (`apps/e2e/specs/contacts.spec.ts`, described in `apps/e2e/docs/e2e.md`).

## 20. Frontend documentation

**Branch:** `docs/frontend`. Workflow 7: `doc-updater`, following the `readme` skill.

### 20.1 README

- [x] README: the web app in the stack, quick start and commands (including unit and e2e tests), screenshots of the board in light and dark.

### 20.2 Frontend architecture doc

- [x] `docs/`: frontend architecture (routes, query keys, the optimistic move flow, the auth refresh flow).

## Out of scope for the MVP

- Features shown in the design but left out: user display name, password reset and email-link sign-in, next-step end time and reschedule reasons, notes on history entries, vacancy source, salary and location, contact roles and role chips, a contact log, shared contact records across applications, CSV import.
