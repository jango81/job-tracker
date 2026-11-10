# MVP roadmap

This roadmap covers the MVP of Job Tracker. Phases 0–10 are the backend: infrastructure, error handling, authentication, job applications, the kanban board and status history. Phases 11–20 are the frontend, built from the [UI design](https://claude.ai/code/artifact/efb3a684-b53b-4065-aad2-53194a261130); see "Frontend MVP" below.

Each phase is one branch created from an up-to-date `main` and contains one logical change. Phases that touch more than ~3 files, add an entity or migration, or change an API contract get a detailed plan from the `planner` agent first (see `CLAUDE.md`, "Agent workflows").

## Tracking progress

The roadmap is also the progress tracker:

- In the phase table, `✅` means the phase is done and merged into `main`; `⬜` means it is not finished.
- Every item and sub-item has a checkbox: `- [ ]` is open, `- [x]` is done. Items inside the phase sections and rows in the endpoint table (the `Done` column) follow the same rule.
- Tick an item in the same branch and commit that implements it, so the roadmap never lags behind the code. Mark the phase `✅` in the table once all its items are ticked and the branch is merged.

## Phase order

| #   | Phase                                   | Branch                           | Done |
| --- | --------------------------------------- | -------------------------------- | ---- |
| 0   | Skeleton                                | `chore/api-skeleton`             | ✅   |
| 1   | Docker (db, api, redis)                 | `chore/docker-setup`             | ✅   |
| 2   | Makefile                                | `chore/makefile`                 | ✅   |
| 3   | GitHub Actions                          | `chore/ci`                       | ✅   |
| 4   | Error handling                          | `feature/problem-details-errors` | ✅   |
| 5   | Authentication                          | `feature/authentication`         | ✅   |
| 6   | Applications CRUD                       | `feature/applications-crud`      | ✅   |
| 7   | Kanban board, moving and status history | `feature/kanban-board`           | ✅   |
| 8   | Recruiter contacts                      | `feature/recruiter-contacts`     | ✅   |
| 9   | Documentation                           | `docs/readme-mvp`                | ✅   |
| 10  | Dependabot                              | `chore/dependabot`               | ⬜   |
| 11  | Web skeleton and CI                     | `chore/web-setup`                | ⬜   |
| 12  | Theme tokens and UI kit                 | `feature/web-ui-kit`             | ⬜   |
| 13  | API client and authentication           | `feature/web-auth`               | ⬜   |
| 14  | E2E tests with Playwright               | `test/web-e2e`                   | ⬜   |
| 15  | Board view                              | `feature/web-board`              | ⬜   |
| 16  | Drag and drop with optimistic moves     | `feature/web-board-dnd`          | ⬜   |
| 17  | Application form                        | `feature/web-application-form`   | ⬜   |
| 18  | Application detail                      | `feature/web-application-detail` | ⬜   |
| 19  | Contacts page                           | `feature/web-contacts-page`      | ⬜   |
| 20  | Frontend documentation                  | `docs/frontend`                  | ⬜   |

The board comes before recruiter contacts because it is the core of the product. On the frontend the same rule holds: the board and moving cards come first, the contacts page last.

## 0. Skeleton

**Branch:** `chore/api-skeleton`. Application scaffolding only, no infrastructure.

- [x] `@nestjs/config` with env validation at startup: `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `JWT_ACCESS_SECRET`, token TTLs, `CORS_ORIGIN`. The app fails fast on invalid config.
- [x] Global prefix `/api` and URI versioning with `v1`.
- [x] TypeORM: a DataSource for the CLI, a `migrations/` folder and `migration:generate`, `migration:run`, `migration:revert` scripts. `synchronize: false`.
- [x] Swagger UI at `/api/docs` (served only when `NODE_ENV=development`).
- [x] Global `ValidationPipe` with `whitelist`, `forbidNonWhitelisted` and `transform`.
- [x] `helmet`, CORS restricted to `CORS_ORIGIN`, a request body size limit.
- [x] Request id middleware (`X-Request-Id`) and a structured logger.
- [x] `GET /api/v1/health` that checks the database and Redis (`@nestjs/terminus`).
- [x] `.env.example`. Remove the default `AppController` and `AppService`.

## 1. Docker (db, api, redis)

**Branch:** `chore/docker-setup`. Workflow 4: `devops-engineer`, then `security-reviewer`.

- [x] `apps/api/Dockerfile`: multi-stage build (pnpm, deps, build, slim runtime), runs as a non-root user, `HEALTHCHECK` on `/api/v1/health`.
- [x] `docker-compose.yml`: `postgres:17` and `redis:7` with volumes and healthchecks. `api` starts after `depends_on: condition: service_healthy`.
- [x] Use the same variable names as `apps/api/.env.example`: pass `POSTGRES_USER`, `POSTGRES_PASSWORD` and `POSTGRES_DB` to the `postgres` image, and start Redis with `--requirepass ${REDIS_PASSWORD}`, because `REDIS_PASSWORD` is required.
- [x] A dev override (hot reload) or a profile that starts only db and redis, so the api can run locally.
- [x] `.dockerignore`. Secrets come only from env and never end up in the image.

## 2. Makefile

**Branch:** `chore/makefile`. Trivial, done in the main session.

- [x] Targets: `help`, `up`, `down`, `logs`, `infra` (db and redis only), `dev`, `build`, `lint`, `format`, `test`, `test-e2e`, `migrate`, `migration-generate name=...`, `migrate-revert`, `db-reset`.
- [x] On Windows `make` is available through Git Bash, WSL or `choco install make`. The Makefile header and the README say so.

## 3. GitHub Actions

**Branch:** `chore/ci`. Workflow 4: `devops-engineer`, then `security-reviewer`.

- [x] `ci.yml` on pull requests and pushes to `main`: pnpm with cache, `format:check`, `lint`, type check, unit tests, api e2e tests, api `build`. The api e2e tests run against a Postgres service container and a password-protected Redis container started in a step (service containers cannot set `--requirepass`), both pinned to the same digests as `docker-compose.yml`; their test-only `POSTGRES_PASSWORD` and `REDIS_PASSWORD` are at least 16 characters.
- [x] Least-privilege `permissions: contents: read`; actions pinned to full commit SHAs with a version comment.
- [x] Optional: build the Docker image without pushing (verifies the Dockerfile). Dependabot is a separate phase 10.
- [x] Frontend checks (added in phase 11): the workspace-wide jobs run them for the web app too.

## 4. Error handling

**Branch:** `feature/problem-details-errors`. Implemented strictly according to [apps/api/docs/errors.md](../apps/api/docs/errors.md).

- [x] A global `ProblemDetailsFilter` that handles everything: `HttpException`, validation errors (an `errors` array with JSON Pointers), malformed JSON, unknown routes (404), 413, 429. Anything else becomes a 500 `internal-error`.
- [x] `DomainException` base and generic domain exceptions (resource not found, conflict, request validation); module-specific exceptions come with their modules.
- [x] Always `Content-Type: application/problem+json`, with `instance` and `requestId`. No internals in responses; stack traces go to the log only.
- [x] Postgres error mapping: `23505` (unique violation) becomes `conflict`, connection errors become `service-unavailable`.
- [x] A `ProblemDetails` Swagger schema and reusable error response decorators.
- [x] Tests: unit tests for the filter and mapper (every exception kind and catalog entry), e2e tests for the types reachable today (`validation-error`, `resource-not-found`, `payload-too-large`, `internal-error`).
- [x] E2E tests for `unauthenticated`, `conflict` and `rate-limited` (added with authentication).
- [x] E2E tests for `forbidden` (via a fixture route; no MVP route returns 403) and `application-not-found`.
- [ ] E2E test for `service-unavailable`.

## 5. Authentication

**Branch:** `feature/authentication`. Workflow 1: `planner`, `backend-developer`, `code-reviewer` + `security-reviewer`, `doc-updater`.

### Data model

- [x] `users`: `id uuid`, `email` (unique, stored lowercase), `password_hash` (argon2id), `created_at`, `updated_at`.
- [x] `sessions`: `id uuid`, `user_id` (FK, `ON DELETE CASCADE`), `refresh_token_hash` (unique index), `expires_at`, `created_at`, `last_used_at`, `user_agent`, `ip`.

### Tokens

- [x] **Access token:** a short-lived JWT (~15 minutes) with `sub = userId` and `sid = sessionId`, sent in `Authorization: Bearer`.
- [x] **Refresh token:** not a JWT. 32 random bytes encoded as base64url. The `sessions` table stores its **SHA-256** hash only. For a high-entropy token this is enough, and unlike bcrypt or argon2 it lets us look up the session by an index. Comparison is constant-time.
- [x] The refresh token travels in a cookie: `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`. JavaScript cannot read it.
- [x] **Rotation:** every refresh issues a new refresh token and overwrites the hash in the same session. The old token stops working immediately.

### Endpoints (`/api/v1/auth`)

| Done | Method | Path        | Behavior                                                                                                                          |
| ---- | ------ | ----------- | --------------------------------------------------------------------------------------------------------------------------------- |
| ✅   | POST   | `/register` | Email and password (8 to 128 characters). Creates the user and a session, returns an access token and sets the refresh cookie     |
| ✅   | POST   | `/login`    | A wrong email and a wrong password return the same `401 unauthenticated`. Response timing does not reveal whether the user exists |
| ✅   | POST   | `/refresh`  | Rotates the refresh token and returns a new access token. An expired or unknown token returns 401                                 |
| ✅   | POST   | `/logout`   | Public, reads the refresh cookie. Deletes that session and always clears the cookie (204)                                         |
| ✅   | GET    | `/me`       | Returns the current user                                                                                                          |

- [x] A global `JwtAuthGuard`; public routes are marked with `@Public()`. A `@CurrentUser()` decorator.
- [x] **Redis** is the storage for `@nestjs/throttler`, with strict limits on `login`, `register` and `refresh`.
- [x] Registering an email that is already taken returns `409 conflict` with a generic `detail`, protected by rate limiting. This is a deliberate trade-off between usability and user enumeration; it is documented in the API docs.
- [x] Tests: unit tests for `AuthService`; an e2e test for the full flow: register → me → refresh → old refresh token rejected → logout → refresh rejected.

## 6. Applications CRUD

**Branch:** `feature/applications-crud`. Workflow 1.

### `applications` table

| Column            | Type / rule                                                                           |
| ----------------- | ------------------------------------------------------------------------------------- |
| `id`              | uuid                                                                                  |
| `user_id`         | FK to `users`, `ON DELETE CASCADE`                                                    |
| `company`         | text, max 200, not blank                                                              |
| `role`            | text, max 200, not blank                                                              |
| `vacancy_url`     | text, nullable (optional), max 2048, absolute `http` and `https` only, no credentials |
| `status`          | enum, see below                                                                       |
| `position`        | int, position inside the status column                                                |
| `next_step_at`    | timestamptz, nullable                                                                 |
| `next_step_label` | text, nullable, for example "Technical interview"                                     |
| `notes`           | text, nullable, max 10000                                                             |
| `created_at`      | timestamptz                                                                           |
| `updated_at`      | timestamptz                                                                           |

A deferrable unique constraint on `(user_id, status, position)` (`DEFERRABLE INITIALLY IMMEDIATE`) keeps positions unique per user and column; its index also serves the board query. Details: [apps/api/docs/applications.md](../apps/api/docs/applications.md).

The column was named `board_order` until migration `RenameBoardOrderToPosition1794160257480` renamed it to `position`.

**Statuses** (board columns) are a fixed enum: `wishlist → applied → screening → interview → offer → rejected`. User-defined columns are out of scope for the MVP.

### Endpoints (`/api/v1/applications`)

- [x] `POST /` creates an application at the end of the chosen column (`wishlist` by default) and writes the first status history entry (`null → status`).
- [x] `GET /:id`, `PATCH /:id`, `DELETE /:id`. `PATCH` does not change the status; that happens only through `move` (phase 7).
- [x] Every query is scoped by `user_id`. A missing application and another user's application both return `404 application-not-found`.

## 7. Kanban board, moving and status history

**Branch:** `feature/kanban-board`. Workflow 1 (a new table and a transactional flow).

### Board

- [x] `GET /api/v1/board` returns every column in status order, with cards sorted by `position`. A card is a lightweight DTO: `id`, `company`, `role`, `nextStepAt`, `nextStepLabel`, plus `contactCount` (added in phase 8).

### Moving a card

`PATCH /api/v1/applications/:id/move` with body `{ status, position }`. Everything runs in **one transaction**:

1. Lock the user's row first (`UsersService.lockForBoardChange`, `FOR NO KEY UPDATE`), following the lock-ordering rule: every board write takes this lock before it reads or changes any application row. Locking application rows is not enough, because an empty target column has no rows to lock.
2. Remove the card from the source column and close the gap in `position` (`BoardPositionService.closeGap` can be reused). Cards shifted by the move keep their `updated_at`, as on delete (a decision to confirm in this phase).
3. Insert it into the target column at `position` (clamped to the valid range) and renumber.
4. If the status changed, insert a row into `status_history`.

- [x] Move `BoardPositionService` from the `applications` module into the new `board` module when it is created. It serves both creating and moving cards, so `BoardModule` exports it and `ApplicationsModule` imports it.

### Status history

- [x] `status_history`: `id`, `application_id` (FK, `ON DELETE CASCADE`), `from_status` (nullable), `to_status`, `changed_at`. Index on `(application_id, changed_at)`. (created in phase 6; the history endpoint stays in this phase)
- [x] `GET /api/v1/applications/:id/history` returns the entries in chronological order.

### Tests

- [x] Integration tests for renumbering: inside one column, between columns, at the edges, out-of-range positions.
- [x] Transaction rollback when any step fails.
- [x] A history entry is written when the status changes and not written when the card moves inside its column.
- [x] E2e test: moving another user's application returns 404.

## 8. Recruiter contacts

**Branch:** `feature/recruiter-contacts`. Workflow 3 (a new table).

- [x] `recruiter_contacts`: `id`, `application_id` (FK, `ON DELETE CASCADE`), `name`, `email` (nullable), `phone` (nullable), `profile_url` (nullable, `http` and `https` only; a generic profile link such as LinkedIn), `note` (nullable).
- [x] Endpoints: `POST /api/v1/applications/:id/contacts`, `PATCH` and `DELETE /api/v1/applications/:id/contacts/:contactId`. Contacts are also returned inside `GET /api/v1/applications/:id`.
- [x] Ownership is checked through the parent application.
- [x] Add `contactCount` to the board card returned by `GET /api/v1/board` (left out in phase 7).

## 9. Documentation

**Branch:** `docs/readme-mvp`. Workflow 7: `doc-updater`, following the `readme` skill.

- [x] README: what the project is, stack, quick start (`make up`, with a note that on Windows `make` comes from Git Bash, WSL or `choco install make`), env variables, commands, Swagger link, tests, a short architecture overview.
- [x] `docs/`: data model (ER diagram), authentication flow, the `position` algorithm.

## 10. Dependabot

**Branch:** `chore/dependabot`. To be done later, after phase 3 (CI). Workflow 6 (dependency changes): `devops-engineer`, then `security-reviewer`.

- [ ] `.github/dependabot.yml` with the `npm` (pnpm workspace), `docker` and `github-actions` ecosystems. Weekly schedule, grouped minor and patch updates.
- [ ] The base images in `apps/api/Dockerfile` and `docker-compose.yml` are pinned by digest; Dependabot keeps the digests up to date. It does not reliably update an image reference inside an `ARG` default, so the Dockerfile must use a literal `FROM node:...@sha256:...` line (today the digest lives in `ARG NODE_IMAGE`).
- [ ] Optional: scan the built Docker image for vulnerabilities (Trivy or Grype) in CI.

# Frontend MVP

The frontend implements the [UI design](https://claude.ai/code/artifact/efb3a684-b53b-4065-aad2-53194a261130) in `apps/web` (today a default Vite + React template). The design has these screens, each in light and dark, desktop (1440 px) and mobile (390 px):

| Screen              | What it shows                                                                                                                                                                              |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Sign in / sign up   | Two-pane page (product pitch + form), `Sign in` / `Create account` tabs, inline error alert                                                                                                |
| Board               | Sidebar (Board, Contacts, disabled "Soon" items), search, next-step filter chips, stage columns with counts, cards with a next-step chip and contact count, error toast with Retry         |
| New board (empty)   | "Start your search" empty state with an `Add application` button                                                                                                                           |
| Application detail  | Header with stage selector, Edit and More actions; Next step card (Reschedule, Mark done); Vacancy; Notes (inline edit); Status history timeline; Recruiter contacts (inline add); AI slot |
| Create / edit form  | Company, role, vacancy link, stage, next step and date, notes, contacts; inline errors with an error summary                                                                               |
| Contacts            | Searchable list of all contacts with role filter chips and a detail panel                                                                                                                  |
| Components & states | Status badge, date chip, card states, column states, contact item, timeline, form field, buttons and toast                                                                                 |

On mobile the board shows one stage at a time (stage tabs), each card has a `Move` button instead of drag and drop, and `New` is a floating action button.

## Design vs API: decisions

The design was drawn before it was checked against the API. Where they differ, the API (phases 0–10) is the source of truth. Confirm each decision before the phase that depends on it; the "Proposed" column is the default.

| #   | Design shows                                                                                      | API today                                                                   | Proposed                                                                                                                                                        | Phase  |
| --- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| D1  | Five columns: Applied → Rejected. A new application "lands in Applied"                            | Six statuses, starting with `wishlist`; `POST` defaults to `wishlist`       | Show all six columns (Wishlist first, in the neutral stage color). The form defaults to `Applied` and sends it explicitly. Empty-state copy says so             | 15, 17 |
| D2  | `Name` field at sign-up, the user's name in the sidebar ("Danil D.")                              | `users` has only `email`                                                    | Drop the `Name` field; the sidebar shows the email and its first letter as the avatar. A display name is a later backend change                                 | 13     |
| D3  | Password hint "At least 10 characters"                                                            | 8 to 128 characters                                                         | Use the API rule: "At least 8 characters"                                                                                                                       | 13     |
| D4  | `Forgot password?`, `Continue with email link`, Terms and Privacy line                            | No such endpoints or pages                                                  | Leave them out (password reset is out of scope)                                                                                                                 | 13     |
| D5  | Notes limit 2000 characters                                                                       | 10000                                                                       | Use 10000                                                                                                                                                       | 17, 18 |
| D6  | Next step with a start and end time ("14:00–15:30") and a meeting line ("Video call with …")      | `next_step_at` (one timestamp) and `next_step_label`                        | Show date and start time only; the form has a date input and an optional time input (no time = start of day, shown as date only). No end time, no meeting line  | 17, 18 |
| D7  | Reschedule dialog with an end time and an optional reason, written to the status history          | `status_history` records status changes only                                | The dialog edits date and time and sends `PATCH`; no reason, no history entry, and the "added to the status history" copy is removed                            | 18     |
| D8  | History entries with free-text notes ("Recruiter call with Mia Laine") and "Next step moved"      | `from_status`, `to_status`, `changed_at`; no note                           | Generate the text from the transition: "Created in Wishlist", "Moved from Screening to Interview". No notes on history entries                                  | 18     |
| D9  | Vacancy block with source, salary range, location ("Helsinki, hybrid"), "Saved Oct 19"            | `vacancy_url`, `created_at`                                                 | Show the link and "Saved {created_at}". "Applied {date}" in the header comes from the first history entry into `applied`, if any. No source, salary or location | 18     |
| D10 | Contact role chips (Recruiter, Hiring manager, Agency, Other); a contact needs an email or phone  | No role on `recruiter_contacts`; email and phone both optional              | Leave out until a backend change adds the contact role and the email-or-phone rule (to be planned later). Until then the contact form has no role chips         | 18     |
| D11 | Contacts page: one person linked to several applications, "Last contact", `Log contact`, LinkedIn | Contacts belong to one application; no contact log; a generic `profile_url` | A read-only list of the user's contacts across applications (a person on two applications appears twice). No "Last contact" or `Log contact`; "Profile" link    | 19     |
| D12 | Board search and filter chips (Overdue, Due in 2 days)                                            | No search or filter parameters                                              | Filter on the client over the `GET /board` data; enough for MVP volumes. API search stays out of scope                                                          | 15     |
| D13 | Form edits the stage of an existing application                                                   | `PATCH` does not change the status; only `move` does                        | The stage field is shown on create only. On edit the stage changes from the detail page or the board                                                            | 17     |
| D14 | Form has a contacts fieldset with one "Email or phone" input                                      | Contacts are separate resources with separate `email` and `phone`           | Remove contacts from the form; they are managed on the detail page only (no multi-request save with partial failures)                                           | 17     |
| D15 | `Import from CSV` on the empty board                                                              | No import                                                                   | Leave it out                                                                                                                                                    | 15     |
| D16 | "Mark done" on the next step                                                                      | —                                                                           | `PATCH` with `nextStepAt: null` and `nextStepLabel: null`                                                                                                       | 18     |
| D17 | "More actions" button on the detail page                                                          | `DELETE /applications/:id`                                                  | The menu holds `Delete`, with a confirmation dialog                                                                                                             | 18     |

- [ ] Decisions D1–D17 confirmed (or changed in this table) before phase 13 starts.

## Frontend conventions

Contracts shared by the frontend phases. General frontend rules (architecture, accessibility, security, tests, layout, copy) live in [`.claude/agents/frontend-developer.md`](../.claude/agents/frontend-developer.md), not here. Every frontend phase runs `fsd-reviewer` in parallel with `code-reviewer` (workflow 1a in `CLAUDE.md`).

- **Routes:** `/login`, `/` (board), `/applications/new`, `/applications/:id`, `/applications/:id/edit`, `/contacts`. Every route except `/login` requires a session.
- **Data:** TanStack Query only, no global store. Query keys: `['board']`, `['application', id]`, `['application', id, 'history']`, `['contacts']`, `['me']`.

## 11. Web skeleton and CI

**Branch:** `chore/web-setup`. Workflow 6 (dependency changes): `frontend-developer`, then `security-reviewer`; `devops-engineer` for the CI job.

- [x] Remove the Vite template (`App.css`, demo assets, counter).
- [x] Dependencies are added in the phase that first imports them, so no package sits unused. This phase adds `@tanstack/react-query` and `react-router`; dev: `vitest`, `@testing-library/react`, `@testing-library/dom`, `@testing-library/jest-dom`, `jsdom`, `msw` (v2, matching the Vitest peer range), `steiger`, `@feature-sliced/steiger-plugin`. Later: `radix-ui`, `lucide-react` and `@testing-library/user-event` (phase 12), `axios` and `zod` (phase 13), `@dnd-kit/core` and `@dnd-kit/sortable` (phase 16), `react-hook-form` and `@hookform/resolvers` (phase 17).
- [x] TypeScript strict mode, the `@/` path alias, `test` and type check scripts (formatting is covered by the root Prettier `format` and `format:check` scripts), the Makefile and turbo targets include the web app.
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

- [x] UI library (added in this phase): [Radix UI Primitives](https://www.radix-ui.com/primitives) (`radix-ui`) for behavior and accessibility, styled with CSS Modules on the theme tokens; [Lucide](https://lucide.dev) (`lucide-react`) for icons. Radix is headless, so it keeps the design's own look and tokens instead of fighting a ready-made theme, and it covers the hard parts of the design: `Dialog` (reschedule, delete confirmation, the mobile stage picker sheet), `Select` (stage), `DropdownMenu` (More actions), `Tabs` (sign in / create account), `Toast` (move rollback). The design's icons are thin stroke icons in the same style as Lucide.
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

  Stage dots: Applied `#64748B` / `#94A3B8`, Screening `#2F5BD3` / `#8AABFF`, Interview `#7A4FD1` / `#B79CFF`, Offer `#1E7A46` / `#7AD6A1`, Rejected `#A0A6AF` / `#6B7380`. Wishlist (D1) uses its own teal, `#0F766E` / `#5EEAD4`, which passes 3:1 on `bg`, `surface` and `surface2` in both themes. Rejected stays below 3:1 in the light theme (design value kept); its dot always sits next to the stage name.

- [x] Inter font; base sizes from the design (14 px body, 13 px labels, 12 px chips).
- [x] Theme switch: the logic (`useTheme` in `shared/lib/theme`, a no-flash inline script in `index.html`) and the `ThemeToggle` component (`shared/ui`) are done in this phase; placing the toggle in the sidebar is part of phase 15's app shell item. Follows `prefers-color-scheme` by default; the user's choice is kept in `localStorage` (wrapped in `try`/`catch`).
- [x] Components: `Button` (primary, secondary, ghost, danger, disabled), `FormField` (label, error, `aria-invalid`, `aria-describedby`), `StatusBadge`, `DateChip`, and styled wrappers over the Radix `Dialog`, `Select`, `DropdownMenu`, `Tabs` and `Toast`.
- [x] Next-step tone as a pure function `getNextStepTone(nextStepAt, now)`: `overdue` (before today), `soon` (today to +2 days), `later`, `none` (no date). The date label: "Overdue · Nov 6", "Today", "Tomorrow", "Wed, Nov 11" (within a week), "Nov 18", "No next step". Unit tests for every boundary, including midnight and time zones.

## 13. API client and authentication

**Branch:** `feature/web-auth`. Workflow 1a; `security-reviewer` is required (auth). Decisions D2–D4.

- [ ] Dependencies: `axios`, `zod` (v4).
- [ ] One axios instance in `@/shared/api` with `baseURL: '/api/v1'`. A request interceptor adds `Authorization: Bearer` from memory; a response interceptor turns `application/problem+json` errors into a typed `ProblemDetails` error (with the `errors` array for validation), parsed with a zod schema. Query functions pass TanStack Query's `signal` to axios, so cancelled queries abort their requests.
- [ ] Every response is parsed with a zod schema before it reaches the cache; TypeScript types are inferred from the schemas (`z.infer`), not written by hand. Schemas live in the `api` segment of the owning entity (`ProblemDetails` in `@/shared/api`) and strip unknown keys, so an additive API change does not break the client. A response that does not match is a contract error: it is logged with the endpoint and the zod issues (no response data) and shown as a generic error.
- [ ] On a `401` the response interceptor calls `POST /auth/refresh` once (single flight: parallel requests wait for the same refresh) and retries the original request once; requests to `/auth/*` are never retried. A failed refresh clears the session and sends the user to `/login`.
- [ ] Session bootstrap on page load: `POST /auth/refresh`, then `GET /auth/me`; a loading state until it settles.
- [ ] Sign in / sign up page as designed: tabs, email and password fields, the inline alert "Email or password is incorrect.", `409` on register shown as a field error, `429` as a "Too many attempts" message.
- [ ] Logout from the sidebar user block (`POST /auth/logout`, clear the query cache).
- [ ] A root `errorElement` with a friendly message and a link back to the board (it also catches a failed lazy page chunk), and a `*` not-found route.
- [ ] Tests: the client's refresh-and-retry flow, the auth page states, the route guard, an unknown path shows the not-found page.

## 14. E2E tests with Playwright

**Branch:** `test/web-e2e`. `frontend-developer` writes the setup and specs, `devops-engineer` adds the CI job, then `code-reviewer` + `security-reviewer` (CI and dependencies).

End-to-end tests run the real app in a browser: web, api, PostgreSQL and Redis, with no mocks. They guard the main user flows on every pull request; each later frontend phase adds specs for its own flows.

- [ ] `@playwright/test` (pinned) in `apps/web`; specs in `apps/web/e2e/` (outside `src/`, so the FSD rules and Vitest do not apply to them). Two projects: `desktop` (Chromium, 1440×960) and `mobile` (Chromium, 390×844, touch). Firefox and WebKit are out of scope for the MVP.
- [ ] The stack under test uses its own database (`job_tracker_e2e`) and Redis, separate from dev data. Global setup runs the migrations; `webServer` starts the built api and `vite preview` (with the same `/api` proxy) on fixed ports.
- [ ] Isolation: every test gets its own user from a fixture that registers through `page.request`. It shares the browser context's cookies, so the app restores the session from the refresh cookie on the first page load. Test data is created through the API with helpers, not through the UI, unless the UI is what the test checks. Tests do not depend on each other and run in parallel.
- [ ] Rate limits: register and login allow 5 requests per minute per IP, which a suite with one user per test exceeds. The fixture clears the e2e Redis (today it holds only throttler counters) before each test; a test that checks the `429` message makes its own attempts after the reset. The API's limits are not changed for tests.
- [ ] Selectors by role, label and text (`getByRole`, `getByLabel`, `getByText`), the way a user and a screen reader find things; a `data-testid` only where an element has no accessible name. No fixed waits (`waitForTimeout`); rely on auto-waiting assertions.
- [ ] Failure artifacts: trace on the first retry, screenshot and video on failure. `retries: 2` in CI, `0` locally. `playwright-report/` and `test-results/` are git-ignored.
- [ ] First specs (auth): sign up lands on the empty board; sign in; a wrong password shows the alert; the session survives a reload; logout returns to `/login`, and protected routes redirect there.
- [ ] Commands: `make e2e` (starts infra, runs the suite) and `make e2e-ui` (Playwright UI mode); a turbo `test:e2e` task for the web app.
- [ ] CI: a `web-e2e` job with PostgreSQL and Redis containers set up like the api e2e job, Playwright's Chromium installed with system dependencies (browser cache keyed by the Playwright version), the api and web builds, the suite, and the HTML report uploaded as an artifact on failure.

## 15. Board view

**Branch:** `feature/web-board`. `frontend-developer`, then `code-reviewer`. Decisions D1, D12, D15.

- [ ] App shell: sidebar (Board, Contacts, disabled "Vacancy match" and "Interview prep" with a "Soon" badge, user block, theme switch) on desktop; top bar on mobile.
- [ ] `GET /board` via `useQuery(['board'])`. Header: "Board" and "{n} active applications" (all except `rejected`).
- [ ] `StageColumn`: colored dot, name, count, `+` link to the form with that stage preselected; the empty column state "No applications in {stage}".
- [ ] `ApplicationCard`: initials avatar, company, role, `DateChip`, contact count with an `aria-label`; the whole card links to the detail page. `entities/application` maps a status to a `StatusBadge` tone (the shared `StatusBadge` knows only tones, not statuses).
- [ ] Search (company or role) and filter chips (All, Overdue, Due in 2 days, with counts), on the client. Counts in column headers stay unfiltered.
- [ ] Empty board: "Start your search" with `Add application`.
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

**Branch:** `feature/web-application-form`. `frontend-developer`, then `code-reviewer` + `security-reviewer` (user-supplied links and free text). Decisions D1, D5, D6, D13, D14.

- [ ] Dependencies: `react-hook-form` and `@hookform/resolvers` (v5, the line that supports zod 4).
- [ ] One form for create (`/applications/new`, title "New application", button `Add to board`) and edit (`/applications/:id/edit`, "Edit application", `Save changes`). Full page on both desktop and mobile, with Close and Cancel.
- [ ] Fields: Company \*, Role \*, Vacancy link, Stage (create only, a `Select`), Next step, Next step date and optional time, Notes.
- [ ] The form is built with react-hook-form and `zodResolver`. The zod schema mirrors the API: company and role required, at most 200 characters; link optional, absolute `http`/`https`, at most 2048; notes at most 10000. Errors are shown after the first submit (`mode: 'onSubmit'`, then `reValidateMode: 'onChange'`), inline and in the summary "{n} fields need attention"; focus moves to the first invalid field.
- [ ] Server `400` errors are mapped to fields by their JSON Pointer with `setError`; anything else becomes a form-level alert.
- [ ] On success: invalidate `['board']` (and `['application', id]` on edit) and go to the detail page.
- [ ] Tests: validation, server error mapping, create and edit flows.
- [ ] E2E: create an application and find it on the board; required-field and link errors; edit it and see the change on the detail page.

## 18. Application detail

**Branch:** `feature/web-application-detail`. `planner` first (many parts), then `frontend-developer`, `code-reviewer` + `security-reviewer` (links, free text). Decisions D5–D10, D16, D17.

- [ ] `useQuery(['application', id])` and `useQuery(['application', id, 'history'])`; a "not found" page for `404 application-not-found`.
- [ ] Header: back link to the board, initials, role, `StatusBadge`, "{company} · Applied {date}"; a stage `Select` that moves the card to the end of the chosen column (`move`); `Edit`; a More actions `DropdownMenu` with `Delete` and a confirmation dialog.
- [ ] Next step card: calendar tile, label, date and time, the tone chip ("In 2 days", "Tomorrow", "Overdue"); `Reschedule` opens a dialog with quick picks (Tomorrow, next Friday, next Monday), date and time; `Mark done` clears the next step. Without a next step the card offers "Add next step".
- [ ] Vacancy: the link and "Saved {date}".
- [ ] Notes: inline edit with a character counter, Ctrl + Enter saves, Esc cancels.
- [ ] Status history: newest first, the current stage with a filled dot and a "Current" tag, generated texts (D8).
- [ ] Recruiter contacts: list with initials, name and email link; an inline "New contact" form (name, email, phone, profile link, note; no role chips, D10); edit and delete.
- [ ] A "Vacancy match · Coming later" placeholder card.
- [ ] Mobile layout: one column, stage as a native `<select>`.
- [ ] Tests: each section, reschedule, notes editing, adding a contact, deleting the application.
- [ ] E2E: reschedule the next step and mark it done; edit notes; add, edit and delete a contact; change the stage and see the new history entry; delete the application and land on the board without it.

## 19. Contacts page

**Branch:** `feature/web-contacts-page`. `frontend-developer`, then `code-reviewer`. Decision D11.

**Depends on** a backend endpoint that lists all contacts of the user's applications (to be planned later). Do not start this phase before it is merged.

- [ ] Desktop: header "Contacts" with "{n} people across {m} applications", search (name, company, email), a table (Name, Company, Application with a stage dot), and a detail panel (Email, Call, contact details, the linked application, the note). Role filter chips come with the contact role (D10).
- [ ] The "No contacts match" state with "Clear search"; the page empty state.
- [ ] Mobile: a list with search; a row opens the contact detail.
- [ ] `Add contact` leads to the application it belongs to (contacts are created on the detail page).
- [ ] Tests: search, selection, empty states.
- [ ] E2E: contacts from two applications are listed; search narrows the list; a row opens its detail with a link to the application.

## 20. Frontend documentation

**Branch:** `docs/frontend`. Workflow 7: `doc-updater`, following the `readme` skill.

- [ ] README: the web app in the stack, quick start and commands (including unit and e2e tests), screenshots of the board in light and dark.
- [ ] `docs/`: frontend architecture (routes, query keys, the optimistic move flow, the auth refresh flow).

## Out of scope for the MVP

- User-defined columns, server-side search and filters, archive.
- Features shown in the design but left out by the decisions above: user display name, password reset and email-link sign-in, next-step end time and reschedule reasons, notes on history entries, vacancy source/salary/location, shared contacts across applications, a contact log, CSV import.
- Next step reminders (BullMQ on the same Redis).
- Password change and reset, email verification.
- Listing and revoking active sessions, refresh token reuse detection.
- A `TRUST_PROXY` setting, so rate limits and stored session IPs use the client address behind a reverse proxy (today the socket address is used).
- A per-email key for the login rate limit, so one account cannot be brute-forced from many IPs.
- Cleanup of expired sessions (today an expired session is deleted only when its refresh token is used).
- A per-user write limit or a cap on applications per user: today writes are limited only per client IP (100 requests per minute), so the total number of applications and contacts of one account is unbounded (contacts are capped at 20 per application).
- **Reminder:** when refresh token reuse detection or expired-session cleanup is implemented, first move session persistence (creating, rotating and deleting `sessions` rows) out of `AuthService` into a `SessionsService`, so `AuthService` only orchestrates. It already has 9 dependencies.
- A per-user cap on the number of applications, and per-user (instead of per-IP) throttling on authenticated write routes.
- Database timeouts: `lock_timeout`, `statement_timeout` and pool connection timeouts, with SQLSTATE `55P03` (lock not available) mapped to a retryable problem. Not part of the MVP phases, but planned as its own `fix/` or `chore/` branch rather than left out.
- License inventory: `pause@0.0.1`, a transitive dependency of `passport`, declares no license.
- Deployment, AI vacancy matching, interview prep.
