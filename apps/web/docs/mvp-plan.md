# MVP plan: frontend

Last updated: 2026-11-10

This plan covers the frontend of the Job Tracker MVP: phases 11–20, built in `apps/web` from the [UI design](https://claude.ai/code/artifact/efb3a684-b53b-4065-aad2-53194a261130). The backend phases 0–10 are in [apps/api/docs/mvp-plan.md](../../api/docs/mvp-plan.md). The API is the source of truth for data, limits and validation: where the design differs from it, the items below follow the API. The phase rules (one branch per phase, tracking progress) are the same as in the backend plan.

## Phase order

| #   | Phase                               | Branch                           | Done |
| --- | ----------------------------------- | -------------------------------- | ---- |
| 11  | Web skeleton and CI                 | `chore/web-setup`                | ✅   |
| 12  | Theme tokens and UI kit             | `feature/web-ui-kit`             | ✅   |
| 13  | API client and authentication       | `feature/web-auth`               | ⬜   |
| 14  | E2E tests with Playwright           | `test/web-e2e`                   | ⬜   |
| 15  | Board view                          | `feature/web-board`              | ⬜   |
| 16  | Drag and drop with optimistic moves | `feature/web-board-dnd`          | ⬜   |
| 17  | Application form                    | `feature/web-application-form`   | ⬜   |
| 18  | Application detail                  | `feature/web-application-detail` | ⬜   |
| 19  | Contacts page                       | `feature/web-contacts-page`      | ⬜   |
| 20  | Frontend documentation              | `docs/frontend`                  | ⬜   |

On the frontend the same rule holds: the board and moving cards come first, the contacts page last.

## Screens

The design is implemented in `apps/web`; phase 11 replaces the default Vite + React template. Each screen is designed in light and dark, desktop (1440 px) and mobile (390 px):

| Screen              | What it shows                                                                                                                                                                      |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign in / sign up   | Two-pane page (product pitch + form), `Sign in` / `Create account` tabs, inline error alert                                                                                        |
| Board               | Sidebar (Board, Contacts, disabled "Soon" items), search, next-step filter chips, stage columns with counts, cards with a next-step chip and contact count, error toast with Retry |
| Empty board         | "Start your search" empty state with an `Add application` button                                                                                                                   |
| Application detail  | Header with stage selector, Edit and More actions; Next step card (Reschedule, Mark done); Vacancy; Notes (inline edit); Status history; Recruiter contacts (inline add); AI slot  |
| Create / edit form  | Company, role, vacancy link, stage (create only), next step and date, notes; inline errors with an error summary                                                                   |
| Contacts            | Searchable list of contacts with a detail panel                                                                                                                                    |
| Components & states | Status badge, date chip, card and column states, contact item, timeline, form field, buttons, toast                                                                                |

On mobile the board shows one stage at a time (stage tabs), each card has a `Move` button instead of drag and drop, and `New` is a floating action button.

## Frontend conventions

Contracts shared by the frontend phases. General frontend rules (architecture, accessibility, security, tests, layout, copy) live in [`.claude/agents/frontend-developer.md`](../../../.claude/agents/frontend-developer.md). Every frontend phase runs `fsd-reviewer` in parallel with `code-reviewer` (workflow 1a in `CLAUDE.md`).

- **Routes:** `/login`, `/` (board), `/applications/new`, `/applications/:id`, `/applications/:id/edit`, `/contacts`. Every route except `/login` requires a session.
- **Data:** TanStack Query only, no global store. Query keys: `['board']`, `['application', id]`, `['application', id, 'history']`, `['contacts']`, `['me']`.

## 11. Web skeleton and CI

**Branch:** `chore/web-setup`. Workflow 6 (dependency changes): `frontend-developer`, then `security-reviewer`; `devops-engineer` for the CI job.

- [x] Remove the Vite template (`App.css`, demo assets, counter).
- [x] Add dependencies in the phase that first imports them. This phase adds `@tanstack/react-query` and `react-router`; dev: `vitest`, `@testing-library/react`, `@testing-library/dom`, `@testing-library/jest-dom`, `jsdom`, `msw` (v2, matching the Vitest peer range), `steiger`, `@feature-sliced/steiger-plugin`. Later: `radix-ui`, `lucide-react` and `@testing-library/user-event` (phase 12), `axios` and `zod` (phase 13), `@dnd-kit/core` and `@dnd-kit/sortable` (phase 16), `react-hook-form` and `@hookform/resolvers` (phase 17).
- [x] TypeScript strict mode, the `@/` path alias, `test` and type check scripts (formatting is covered by the root Prettier scripts); the Makefile and turbo targets include the web app.
- [x] Vite dev proxy: `/api` → the api. The browser sees one origin, so the `SameSite=Strict` refresh cookie (`Path=/api/v1/auth`) works without CORS credentials.
- [x] Folder structure: a light [Feature-Sliced Design](https://feature-sliced.design) with the layers `app`, `pages`, `widgets`, `features`, `entities`, `shared` (no `processes`). A layer is created together with its first slice (this phase creates `app` and `pages`), and segments are named by purpose (`app/query`, not `app/providers`), as Steiger checks. Rules: a layer imports only from the layers below it; slices of one layer do not import each other; every slice exposes a public API (`index.ts`) and nothing imports its internals; code starts inside its page and moves to `features` or `entities` only when a second place needs it or it is a separate user action. Planned slices:

  | Layer      | Slices                                                                                                                                 |
  | ---------- | -------------------------------------------------------------------------------------------------------------------------------------- |
  | `app`      | segments: `query` (QueryClient), `router`, global styles and theme tokens                                                              |
  | `pages`    | `login`, `board`, `application-detail`, `application-form`, `contacts`                                                                 |
  | `widgets`  | `app-shell` (sidebar, mobile top bar), `board` (columns, cards, DnD context), `status-history`                                         |
  | `features` | `auth`, `move-application`, `board-filters`, `reschedule-next-step`, `edit-notes`, `manage-contacts`, `delete-application`             |
  | `entities` | `application` (types, queries, `ApplicationCard`, `StatusBadge`), `contact` (types, `ContactItem`), `session` (access token, `useMe`)  |
  | `shared`   | `api` (axios instance, refresh and retry, `ProblemDetails`), `ui` (`Button`, `FormField`, Radix wrappers, `DateChip`), `lib`, `config` |

- [x] Router with the routes above and placeholder pages; a `QueryClientProvider`.
- [x] CI: no separate web job; the workspace-wide jobs run the web lint, [Steiger](https://github.com/feature-sliced/steiger) (the FSD layer and import rules), format check, type check, tests and `build` through turbo (closes the open item in phase 3).

## 12. Theme tokens and UI kit

**Branch:** `feature/web-ui-kit`. `frontend-developer`, then `code-reviewer`. Built from the "Components & states" artboard.

- [x] UI library: [Radix UI Primitives](https://www.radix-ui.com/primitives) (`radix-ui`) for behavior and accessibility, styled with CSS Modules on the theme tokens; [Lucide](https://lucide.dev) (`lucide-react`) for icons. Radix is headless, so it keeps the design's own look and tokens, and it covers the hard parts: `Dialog` (reschedule, delete confirmation, the mobile stage picker sheet), `Select` (stage), `DropdownMenu` (More actions), `Tabs` (sign in / create account), `Toast` (move rollback).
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
- [x] Theme switch: the logic (`useTheme` in `shared/lib/theme`, a no-flash inline script in `index.html`) and the `ThemeToggle` component (`shared/ui`). Follows `prefers-color-scheme` by default; the user's choice is kept in `localStorage` (wrapped in `try`/`catch`). Placing it in the sidebar is part of phase 15.
- [x] Components: `Button` (primary, secondary, ghost, danger, disabled), `FormField` (label, error, `aria-invalid`, `aria-describedby`), `StatusBadge`, `DateChip`, and styled wrappers over the Radix `Dialog`, `Select`, `DropdownMenu`, `Tabs` and `Toast`.
- [x] Next-step tone as a pure function `getNextStepTone(nextStepAt, now)`: `overdue` (before today), `soon` (today to +2 days), `later`, `none` (no date). The date label: "Overdue · Nov 6", "Today", "Tomorrow", "Wed, Nov 11" (within a week), "Nov 18", "No next step". Unit tests for every boundary, including midnight and time zones.

## 13. API client and authentication

**Branch:** `feature/web-auth`. Workflow 1a; `security-reviewer` is required (auth).

- [ ] Dependencies: `axios`, `zod` (v4).
- [ ] One axios instance in `@/shared/api` with `baseURL: '/api/v1'`. A request interceptor adds `Authorization: Bearer` from memory; a response interceptor turns `application/problem+json` errors into a typed `ProblemDetails` error (with the `errors` array for validation), parsed with a zod schema. Query functions pass TanStack Query's `signal` to axios, so cancelled queries abort their requests.
- [ ] Every response is parsed with a zod schema before it reaches the cache; TypeScript types are inferred with `z.infer`, not written by hand. Schemas live in the `api` segment of the owning entity (`ProblemDetails` in `@/shared/api`) and strip unknown keys, so an additive API change does not break the client. A response that does not match is a contract error: it is logged with the endpoint and the zod issues (no response data) and shown as a generic error.
- [ ] On a `401` the response interceptor calls `POST /auth/refresh` once (single flight: parallel requests wait for the same refresh) and retries the original request once; requests to `/auth/*` are never retried. A failed refresh clears the session and sends the user to `/login`.
- [ ] Session bootstrap on page load: `POST /auth/refresh`, then `GET /auth/me`; a loading state until it settles.
- [ ] Sign in / sign up page: tabs; email and password fields. No `Name` field, because the API has no display name: the sidebar shows the email and its first letter as the avatar. The password hint is "At least 8 characters" (the API rule). No "Forgot password?", "Continue with email link" or Terms and Privacy line, because password reset is out of scope. Inline alert "Email or password is incorrect."; `409` on register as a field error; `429` as "Too many attempts".
- [ ] Logout from the sidebar user block (`POST /auth/logout`, clear the query cache).
- [ ] A root `errorElement` with a friendly message and a link back to the board (it also catches a failed lazy page chunk), and a `*` not-found route.
- [ ] Tests: the client's refresh-and-retry flow, the auth page states, the route guard, an unknown path shows the not-found page.

## 14. E2E tests with Playwright

**Branch:** `test/web-e2e`. `frontend-developer` writes the setup and specs, `devops-engineer` adds the CI job, then `code-reviewer` + `security-reviewer` (CI and dependencies).

End-to-end tests run the real app in a browser: web, api, PostgreSQL and Redis, with no mocks. They guard the main user flows on every pull request; each later frontend phase adds specs for its own flows.

- [ ] `@playwright/test` (pinned) in `apps/web`; specs in `apps/web/e2e/` (outside `src/`, so the FSD rules and Vitest do not apply). Two projects: `desktop` (Chromium, 1440×960) and `mobile` (Chromium, 390×844, touch). Firefox and WebKit are out of scope for the MVP.
- [ ] The stack under test uses its own database (`job_tracker_e2e`) and Redis, separate from dev data. Global setup runs the migrations; `webServer` starts the built api and `vite preview` (with the same `/api` proxy) on fixed ports.
- [ ] Isolation: every test gets its own user from a fixture that registers through `page.request`. It shares the browser context's cookies, so the app restores the session from the refresh cookie on the first page load. Test data is created through the API with helpers, not through the UI, unless the UI is what the test checks. Tests do not depend on each other and run in parallel.
- [ ] Rate limits: register and login allow 5 requests per minute per IP, which a suite with one user per test exceeds. The fixture clears the e2e Redis (today it holds only throttler counters) before each test; a test that checks the `429` message makes its own attempts after the reset. The API's limits are not changed for tests.
- [ ] Selectors by role, label and text (`getByRole`, `getByLabel`, `getByText`); a `data-testid` only where an element has no accessible name. No fixed waits (`waitForTimeout`); rely on auto-waiting assertions.
- [ ] Failure artifacts: trace on the first retry, screenshot and video on failure. `retries: 2` in CI, `0` locally. `playwright-report/` and `test-results/` are git-ignored.
- [ ] First specs (auth): sign up lands on the empty board; sign in; a wrong password shows the alert; the session survives a reload; logout returns to `/login`, and protected routes redirect there.
- [ ] Commands: `make e2e` (starts infra, runs the suite) and `make e2e-ui` (Playwright UI mode); a turbo `test:e2e` task for the web app.
- [ ] CI: a `web-e2e` job with PostgreSQL and Redis containers set up like the api e2e job, Playwright's Chromium installed with system dependencies (browser cache keyed by the Playwright version), the api and web builds, the suite, and the HTML report uploaded as an artifact on failure.

## 15. Board view

**Branch:** `feature/web-board`. `frontend-developer`, then `code-reviewer`.

- [ ] App shell: sidebar (Board, Contacts, disabled "Vacancy match" and "Interview prep" with a "Soon" badge, user block, theme switch) on desktop; top bar on mobile.
- [ ] `GET /board` via `useQuery(['board'])`. Header: "Board" and "{n} active applications" (all except `rejected`).
- [ ] Six columns in status order: Wishlist first (its own teal), then Applied → Rejected. `StageColumn`: colored dot, name, count, a `+` link to the form with that stage preselected, and the empty state "No applications in {stage}". Counts in column headers stay unfiltered.
- [ ] `ApplicationCard`: initials avatar, company, role, `DateChip`, contact count with an `aria-label`; the whole card links to the detail page. `entities/application` maps a status to a `StatusBadge` tone (the shared `StatusBadge` knows only tones, not statuses).
- [ ] Search (company or role) and filter chips (All, Overdue, Due in 2 days, with counts), on the client over the `GET /board` data; API search stays out of scope.
- [ ] Empty board: "Start your search" with `Add application`; the copy says that a new application starts in Applied. No "Import from CSV" (the API has no import).
- [ ] Mobile: stage tabs with counts (horizontal scroll), one column of cards, the column empty state, the floating `New` button.
- [ ] Loading skeleton and an error state with a retry button.
- [ ] Tests: columns and counts, filters and search, empty states, mobile tabs.
- [ ] E2E: a new user sees the empty board; applications created through the API appear in their columns with the right next-step chips; search and filters narrow the cards; on mobile the stage tabs switch columns.

## 16. Drag and drop with optimistic moves

**Branch:** `feature/web-board-dnd`. `planner` first (the core interaction), then `frontend-developer`, `code-reviewer`.

- [ ] Dependencies: `@dnd-kit/core` and `@dnd-kit/sortable` (peers accepting React 19).
- [ ] dnd kit with pointer, touch and keyboard sensors. Keyboard: Space picks up, arrows move, Space drops; screen reader announcements for pick up, move and drop.
- [ ] Cards are sortable inside a column and droppable across columns; the drop index becomes `position` in `PATCH /applications/:id/move`.
- [ ] `DragOverlay`: the lifted copy with an accent border, a large shadow and a 2° tilt; the source card at 45% opacity; the target column gets the `accentSoft` background and an accent outline.
- [ ] `useMoveApplication`: `onMutate` cancels `['board']` queries, snapshots the cache and moves the card locally (same renumbering as the API); `onError` restores the snapshot and shows the toast "Couldn't move {company}. The save to {to} failed, so it's back in {from}." with Retry and Dismiss; `onSettled` invalidates `['board']`.
- [ ] Pending card: "Saving…" label and 80% opacity. A rolled-back card gets a red border that fades after 2 s.
- [ ] Mobile: the `Move` button on a card opens a stage picker (a `Dialog` styled as a bottom sheet) and moves the card to the end of the chosen column through the same mutation.
- [ ] Tests: optimistic update, rollback on an API error, retry, a move inside one column, keyboard moving.
- [ ] E2E: drag a card to another column and reload, and it stays there; reorder inside a column; move a card with the keyboard; with the `move` request routed to a `500` the card returns to its column and the toast's Retry moves it again; on mobile the `Move` stage picker.

## 17. Application form

**Branch:** `feature/web-application-form`. `frontend-developer`, then `code-reviewer` + `security-reviewer` (user-supplied links and free text).

- [ ] Dependencies: `react-hook-form` and `@hookform/resolvers` (v5, the line that supports zod 4).
- [ ] One form for create (`/applications/new`, title "New application", button `Add to board`) and edit (`/applications/:id/edit`, "Edit application", `Save changes`). Full page on desktop and mobile, with Close and Cancel.
- [ ] Fields: Company \*, Role \*, Vacancy link, Next step, Next step date and optional time (no time means start of day, shown as the date only; no end time), Notes (at most 10000 characters). Stage is shown on create only: a `Select` that defaults to `Applied` and is sent explicitly, because the API's `POST` defaults to `wishlist`. On edit the stage changes from the detail page or the board, since `PATCH` never changes the status.
- [ ] No contacts fieldset: contacts are managed on the detail page only, which avoids a multi-request save with partial failures.
- [ ] The form is built with react-hook-form and `zodResolver`. The zod schema mirrors the API: company and role required, at most 200 characters; link optional, absolute `http`/`https`, at most 2048; notes at most 10000. Errors are shown after the first submit (`mode: 'onSubmit'`, then `reValidateMode: 'onChange'`), inline and in the summary "{n} fields need attention"; focus moves to the first invalid field.
- [ ] Server `400` errors are mapped to fields by their JSON Pointer with `setError`; anything else becomes a form-level alert.
- [ ] On success: invalidate `['board']` (and `['application', id]` on edit) and go to the detail page.
- [ ] Tests: validation, server error mapping, create and edit flows.
- [ ] E2E: create an application and find it on the board; required-field and link errors; edit it and see the change on the detail page.

## 18. Application detail

**Branch:** `feature/web-application-detail`. `planner` first (many parts), then `frontend-developer`, `code-reviewer` + `security-reviewer` (links, free text).

- [ ] `useQuery(['application', id])` and `useQuery(['application', id, 'history'])`; a "not found" page for `404 application-not-found`.
- [ ] Header: back link to the board, initials, role, `StatusBadge`, "{company} · Applied {date}" (the date is the first history entry into `applied`; omitted if there is none); a stage `Select` that moves the card to the end of the chosen column (`move`); `Edit`; a More actions `DropdownMenu` with `Delete` and a confirmation dialog.
- [ ] Next step card: calendar tile, label, date and time, and the tone chip ("In 2 days", "Tomorrow", "Overdue"); no end time and no meeting line. `Reschedule` opens a dialog with quick picks (Tomorrow, next Friday, next Monday) and a date and optional time input; it sends `PATCH` only, with no reason and no history entry. `Mark done` sends `PATCH` with `nextStepAt: null` and `nextStepLabel: null`. Without a next step the card offers "Add next step".
- [ ] Vacancy: the link and "Saved {created_at}". No source, salary or location.
- [ ] Notes: inline edit with a character counter (limit 10000), Ctrl + Enter saves, Esc cancels.
- [ ] Status history: newest first, the current stage with a filled dot and a "Current" tag. Texts are generated from the transition ("Created in Wishlist", "Moved from Screening to Interview"); entries have no notes.
- [ ] Recruiter contacts: list with initials, name and email link; an inline "New contact" form (name, email, phone, profile link, note). No role chips, and email and phone both stay optional; edit and delete.
- [ ] A "Vacancy match · Coming later" placeholder card.
- [ ] Mobile layout: one column, stage as a native `<select>`.
- [ ] Tests: each section, reschedule, notes editing, adding a contact, deleting the application.
- [ ] E2E: reschedule the next step and mark it done; edit notes; add, edit and delete a contact; change the stage and see the new history entry; delete the application and land on the board without it.

## 19. Contacts page

**Branch:** `feature/web-contacts-page`. `frontend-developer`, then `code-reviewer`.

**Depends on** a backend endpoint that lists all contacts of the user's applications (to be planned later). Do not start this phase before it is merged.

- [ ] A read-only list of the user's contacts across applications; a person linked to two applications appears twice. No "Last contact" and no "Log contact". Desktop: header "Contacts" with "{n} people across {m} applications", search (name, company, email), a table (Name, Company, Application with a stage dot), and a detail panel (email, phone, a "Profile" link, the linked application, the note). No role filter chips.
- [ ] Empty states: "No contacts match" with "Clear search", and the page empty state.
- [ ] Mobile: a list with search; a row opens the contact detail.
- [ ] `Add contact` leads to the application it belongs to (contacts are created on the detail page).
- [ ] Tests: search, selection, empty states.
- [ ] E2E: contacts from two applications are listed; search narrows the list; a row opens its detail with a link to the application.

## 20. Frontend documentation

**Branch:** `docs/frontend`. Workflow 7: `doc-updater`, following the `readme` skill.

- [ ] README: the web app in the stack, quick start and commands (including unit and e2e tests), screenshots of the board in light and dark.
- [ ] `docs/`: frontend architecture (routes, query keys, the optimistic move flow, the auth refresh flow).

## Out of scope for the MVP

- Features shown in the design but left out: user display name, password reset and email-link sign-in, next-step end time and reschedule reasons, notes on history entries, vacancy source, salary and location, contact roles and role chips, a contact log, shared contact records across applications, CSV import.
