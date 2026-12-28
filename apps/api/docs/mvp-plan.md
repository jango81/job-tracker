# MVP plan: backend

Last updated: 2026-12-28

This plan covers the backend of the Job Tracker MVP: phases 0–12, from infrastructure and error handling through authentication, job applications, the kanban board, status history, recruiter contacts and documentation. The frontend plan in [apps/web/docs/mvp-plan.md](../../web/docs/mvp-plan.md) numbers its phases 11–20 on its own, so phases 11 and 12 here are not the frontend phases with the same numbers.

Each phase is one branch created from an up-to-date `main` and contains one logical change. Phases that touch more than ~3 files, add an entity or migration, or change an API contract get a detailed plan from the `planner` agent first (see `CLAUDE.md`, "Agent workflows").

## Tracking progress

The plan is also the progress tracker:

- In the phase table, `✅` means the phase is done and merged into `main`; `⬜` means it is not finished.
- Every item and sub-item has a checkbox: `- [ ]` is open, `- [x]` is done. Items inside the phase sections and rows in the endpoint table (the `Done` column) follow the same rule.
- Phases are split into tasks (`N.k`). A task is one checkpoint: tick its items and commit them on their own, with their tests.
- Tick an item in the same branch and commit that implements it, so the plan never lags behind the code. Mark the phase `✅` in the table once all its items are ticked and the branch is merged.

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
| 10  | Dependabot                              | `chore/dependabot`               | ✅   |
| 11  | Logout by session                       | `fix/api-logout-by-session`      | ✅   |
| 12  | Contacts list                           | `feature/api-contacts-list`      | ✅   |

The board comes before recruiter contacts because it is the core of the product.

## 0. Skeleton

**Branch:** `chore/api-skeleton`. Application scaffolding only, no infrastructure.

### 0.1 Configuration and cleanup

- [x] `@nestjs/config` with env validation at startup: `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `JWT_ACCESS_SECRET`, token TTLs, `CORS_ORIGIN`. The app fails fast on invalid config.
- [x] `.env.example`. Remove the default `AppController` and `AppService`.

### 0.2 HTTP baseline

- [x] Global prefix `/api` and URI versioning with `v1`.
- [x] Global `ValidationPipe` with `whitelist`, `forbidNonWhitelisted` and `transform`.
- [x] `helmet`, CORS restricted to `CORS_ORIGIN`, a request body size limit.

### 0.3 Database tooling

- [x] TypeORM: a DataSource for the CLI, a `migrations/` folder and `migration:generate`, `migration:run`, `migration:revert` scripts. `synchronize: false`.

### 0.4 Observability, health and Swagger

- [x] Request id middleware (`X-Request-Id`) and a structured logger.
- [x] `GET /api/v1/health` that checks the database and Redis (`@nestjs/terminus`).
- [x] Swagger UI at `/api/docs` (served only when `NODE_ENV=development`).

## 1. Docker (db, api, redis)

**Branch:** `chore/docker-setup`. Workflow 4: `devops-engineer`, then `security-reviewer`.

### 1.1 API image

- [x] `apps/api/Dockerfile`: multi-stage build (pnpm, deps, build, slim runtime), runs as a non-root user, `HEALTHCHECK` on `/api/v1/health`.
- [x] `.dockerignore`. Secrets come only from env and never end up in the image.

### 1.2 Compose stack

- [x] `docker-compose.yml`: `postgres:17` and `redis:7` with volumes and healthchecks. `api` starts after `depends_on: condition: service_healthy`.
- [x] Use the same variable names as `apps/api/.env.example`: pass `POSTGRES_USER`, `POSTGRES_PASSWORD` and `POSTGRES_DB` to the `postgres` image, and start Redis with `--requirepass ${REDIS_PASSWORD}`, because `REDIS_PASSWORD` is required.

### 1.3 Local development

- [x] A dev override (hot reload) or a profile that starts only db and redis, so the api can run locally.

## 2. Makefile

**Branch:** `chore/makefile`. Trivial, done in the main session.

### 2.1 Targets

- [x] Targets: `help`, `up`, `down`, `logs`, `infra` (db and redis only), `dev`, `build`, `lint`, `format`, `test`, `test-e2e`, `migrate`, `migration-generate name=...`, `migrate-revert`, `db-reset`.

### 2.2 Windows note

- [x] On Windows `make` is available through Git Bash, WSL or `choco install make`. The Makefile header and the README say so.

## 3. GitHub Actions

**Branch:** `chore/ci`. Workflow 4: `devops-engineer`, then `security-reviewer`.

### 3.1 CI workflow

- [x] `ci.yml` on pull requests and pushes to `main`: pnpm with cache, `format:check`, `lint`, type check, unit tests, api e2e tests, api `build`. The api e2e tests run against the PostgreSQL and password-protected Redis of `docker-compose.e2e.yml` (since phase 10; before that, containers defined in the workflow); their test-only `POSTGRES_PASSWORD` and `REDIS_PASSWORD` are at least 16 characters.

### 3.2 Workflow hardening

- [x] Least-privilege `permissions: contents: read`; actions pinned to full commit SHAs with a version comment.

### 3.3 Docker build check

- [x] Optional: build the Docker image without pushing (verifies the Dockerfile). Dependabot is a separate phase 10.

### 3.4 Frontend checks

- [x] Frontend checks (added in phase 11, see the [frontend plan](../../web/docs/mvp-plan.md)): the workspace-wide jobs run them for the web app too.

## 4. Error handling

**Branch:** `feature/problem-details-errors`. Implemented strictly according to [errors.md](./errors.md).

### 4.1 Global exception filter

- [x] A global `ProblemDetailsFilter` that handles everything: `HttpException`, validation errors (an `errors` array with JSON Pointers), malformed JSON, unknown routes (404), 413, 429. Anything else becomes a 500 `internal-error`.

### 4.2 Domain exceptions

- [x] `DomainException` base and generic domain exceptions (resource not found, conflict, request validation); module-specific exceptions come with their modules.

### 4.3 Response format

- [x] Always `Content-Type: application/problem+json`, with `instance` and `requestId`. No internals in responses; stack traces go to the log only.

### 4.4 Postgres error mapping

- [x] Postgres error mapping: `23505` (unique violation) becomes `conflict`, connection errors become `service-unavailable`.

### 4.5 Swagger schema

- [x] A `ProblemDetails` Swagger schema and reusable error response decorators.

### 4.6 Unit and reachable-type e2e tests

- [x] Tests: unit tests for the filter and mapper (every exception kind and catalog entry), e2e tests for the types reachable today (`validation-error`, `resource-not-found`, `payload-too-large`, `internal-error`).

### 4.7 E2E for authentication errors

- [x] E2E tests for `unauthenticated`, `conflict` and `rate-limited` (added with authentication).

### 4.8 E2E for forbidden and application-not-found

- [x] E2E tests for `forbidden` (via a fixture route; no MVP route returns 403) and `application-not-found`.

### 4.9 E2E for service-unavailable

- [ ] E2E test for `service-unavailable`.

## 5. Authentication

**Branch:** `feature/authentication`. Workflow 1: `planner`, `backend-developer`, `code-reviewer` + `security-reviewer`, `doc-updater`.

### 5.1 Users and sessions tables

- [x] `users`: `id uuid`, `email` (unique, stored lowercase), `password_hash` (argon2id), `created_at`, `updated_at`.
- [x] `sessions`: `id uuid`, `user_id` (FK, `ON DELETE CASCADE`), `refresh_token_hash` (unique index), `expires_at`, `created_at`, `last_used_at`, `user_agent`, `ip`.

### 5.2 Access token

- [x] **Access token:** a short-lived JWT (~15 minutes) with `sub = userId` and `sid = sessionId`, sent in `Authorization: Bearer`.

### 5.3 Refresh token and rotation

- [x] **Refresh token:** not a JWT. 32 random bytes encoded as base64url. The `sessions` table stores its **SHA-256** hash only. For a high-entropy token this is enough, and unlike bcrypt or argon2 it lets us look up the session by an index. Comparison is constant-time.
- [x] The refresh token travels in a cookie: `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`. JavaScript cannot read it.
- [x] **Rotation:** every refresh issues a new refresh token and overwrites the hash in the same session. The old token stops working immediately.

### 5.4 Endpoints (`/api/v1/auth`)

| Done | Method | Path        | Behavior                                                                                                                          |
| ---- | ------ | ----------- | --------------------------------------------------------------------------------------------------------------------------------- |
| ✅   | POST   | `/register` | Email and password (8 to 128 characters). Creates the user and a session, returns an access token and sets the refresh cookie     |
| ✅   | POST   | `/login`    | A wrong email and a wrong password return the same `401 unauthenticated`. Response timing does not reveal whether the user exists |
| ✅   | POST   | `/refresh`  | Rotates the refresh token and returns a new access token. An expired or unknown token returns 401                                 |
| ✅   | POST   | `/logout`   | Public, reads the refresh cookie. Deletes that session and always clears the cookie (204)                                         |
| ✅   | GET    | `/me`       | Returns the current user                                                                                                          |

- [x] Registering an email that is already taken returns `409 conflict` with a generic `detail`, protected by rate limiting. This is a deliberate trade-off between usability and user enumeration; it is documented in the API docs.

### 5.5 Guard and throttling

- [x] A global `JwtAuthGuard`; public routes are marked with `@Public()`. A `@CurrentUser()` decorator.
- [x] **Redis** is the storage for `@nestjs/throttler`, with strict limits on `login`, `register` and `refresh`.

### 5.6 Tests

- [x] Tests: unit tests for `AuthService`; an e2e test for the full flow: register → me → refresh → old refresh token rejected → logout → refresh rejected.

## 6. Applications CRUD

**Branch:** `feature/applications-crud`. Workflow 1.

### 6.1 Applications table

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

A deferrable unique constraint on `(user_id, status, position)` (`DEFERRABLE INITIALLY IMMEDIATE`) keeps positions unique per user and column; its index also serves the board query. Details: [applications.md](./applications.md).

The column was named `board_order` until migration `RenameBoardOrderToPosition1794160257480` renamed it to `position`.

**Statuses** (board columns) are a fixed enum: `wishlist → applied → screening → interview → offer → rejected`. User-defined columns are out of scope for the MVP.

### 6.2 Create endpoint

- [x] `POST /api/v1/applications` creates an application at the end of the chosen column (`wishlist` by default) and writes the first status history entry (`null → status`).

### 6.3 Read, update and delete endpoints

- [x] `GET /:id`, `PATCH /:id`, `DELETE /:id`. `PATCH` does not change the status; that happens only through `move` (phase 7).
- [x] Every query is scoped by `user_id`. A missing application and another user's application both return `404 application-not-found`.

## 7. Kanban board, moving and status history

**Branch:** `feature/kanban-board`. Workflow 1 (a new table and a transactional flow).

### 7.1 Board query and board module

- [x] `GET /api/v1/board` returns every column in status order, with cards sorted by `position`. A card is a lightweight DTO: `id`, `company`, `role`, `nextStepAt`, `nextStepLabel`, plus `contactCount` (added in phase 8).
- [x] Move `BoardPositionService` from the `applications` module into the new `board` module when it is created. It serves both creating and moving cards, so `BoardModule` exports it and `ApplicationsModule` imports it.

### 7.2 Moving a card

`PATCH /api/v1/applications/:id/move` with body `{ status, position }`. Everything runs in **one transaction**:

1. Lock the user's row first (`UsersService.lockForBoardChange`, `FOR NO KEY UPDATE`), following the lock-ordering rule: every board write takes this lock before it reads or changes any application row. Locking application rows is not enough, because an empty target column has no rows to lock.
2. Remove the card from the source column and close the gap in `position` (`BoardPositionService.closeGap` can be reused). Cards shifted by the move keep their `updated_at`, as on delete (a decision to confirm in this phase).
3. Insert it into the target column at `position` (clamped to the valid range) and renumber.
4. If the status changed, insert a row into `status_history`.

- [x] E2E: moving another user's application returns 404.

### 7.3 Status history

- [x] `status_history`: `id`, `application_id` (FK, `ON DELETE CASCADE`), `from_status` (nullable), `to_status`, `changed_at`. Index on `(application_id, changed_at)`. (created in phase 6; the history endpoint stays in this phase)
- [x] `GET /api/v1/applications/:id/history` returns the entries in chronological order.

### 7.4 Tests for the move flow

- [x] Integration tests for renumbering: inside one column, between columns, at the edges, out-of-range positions.
- [x] Transaction rollback when any step fails.
- [x] A history entry is written when the status changes and not written when the card moves inside its column.

## 8. Recruiter contacts

**Branch:** `feature/recruiter-contacts`. Workflow 3 (a new table).

### 8.1 Contacts table and endpoints

- [x] `recruiter_contacts`: `id`, `application_id` (FK, `ON DELETE CASCADE`), `name`, `email` (nullable), `phone` (nullable), `profile_url` (nullable, `http` and `https` only; a generic profile link such as LinkedIn), `note` (nullable).
- [x] Endpoints: `POST /api/v1/applications/:id/contacts`, `PATCH` and `DELETE /api/v1/applications/:id/contacts/:contactId`. Contacts are also returned inside `GET /api/v1/applications/:id`.
- [x] Ownership is checked through the parent application.

### 8.2 Contact count on the board

- [x] Add `contactCount` to the board card returned by `GET /api/v1/board` (left out in phase 7).

## 9. Documentation

**Branch:** `docs/readme-mvp`. Workflow 7: `doc-updater`, following the `readme` skill.

### 9.1 README

- [x] README: what the project is, stack, quick start (`make up`, with a note that on Windows `make` comes from Git Bash, WSL or `choco install make`), env variables, commands, Swagger link, tests, a short architecture overview.

### 9.2 Technical docs

- [x] `docs/`: data model (ER diagram), authentication flow, the `position` algorithm.

## 10. Dependabot

**Branch:** `chore/dependabot`. Workflow 6 (dependency changes): `devops-engineer`, then `security-reviewer`.

### 10.1 Dependabot configuration

- [x] `.github/dependabot.yml` with the `npm` (pnpm workspace), `docker` (the Dockerfile), `docker-compose` (a separate ecosystem) and `github-actions` ecosystems. Weekly schedule, grouped minor and patch updates, a 7-day cooldown for new releases. Major updates of the `node`, `postgres` and `redis` images are ignored: they are a manual decision.

### 10.2 Digest pinning

- [x] The base images in `apps/api/Dockerfile`, `docker-compose.yml` and `docker-compose.e2e.yml` are pinned by digest, for Dependabot to update. It does not reliably update an image reference inside an `ARG` default, so the Dockerfile has one literal `FROM node:...@sha256:...` line, shared by the build and runtime stages. The Alpine version in the tags is bumped by hand.
- [x] Dependabot does not update images in workflow `services` or action inputs, so the api e2e tests in CI use `docker-compose.e2e.yml` instead of their own copies of the PostgreSQL and Redis images.

### 10.3 Image scanning

- [x] Optional: the `image-scan` job in `ci.yml` scans the built Docker image with Grype and fails on HIGH and CRITICAL vulnerabilities that have a fix. It does not block the deploy.
- [x] The scan passes. The fixable HIGH and CRITICAL vulnerabilities of the first scan were all in the base image: Node is updated to 24.24.0, and the runtime stage runs `apk upgrade`.

## 11. Logout by session

**Branch:** `fix/api-logout-by-session`. Found in the frontend security review of task 13.5. Workflow 1 (`backend-developer`, then `code-reviewer` + `security-reviewer`).

### 11.1 Logout survives a rotated refresh token

- [x] `AuthService.logout` deletes the session by the current refresh-token hash, and `refresh()` rotates that hash on the same row. A refresh that the server handles just before the logout makes the logout delete nothing, and the browser can keep the rotated cookie. The web client already blocks new refreshes during a logout (logout gate), but the server should end the session regardless: put the session id in the refresh token (`<sessionId>.<secret>`) and delete by id after a constant-time hash check, or keep the previous hash and match either one in `logout`.
- [x] Tests: logout with a token that was rotated a moment before still deletes the session; a later refresh with either cookie is refused.

The previous-hash option was chosen (`sessions.previous_refresh_token_hash`). A `<sessionId>.<secret>` token checked against the current hash would still fail after a rotation, so the session id alone does not fix the race. Only one rotation back is covered; see [authentication.md, "Logout"](./authentication.md#logout).

## 12. Contacts list

**Branch:** `feature/api-contacts-list`. Workflow 1 (a new endpoint, no migration). The frontend contacts page (phase 19 in the [frontend plan](../../web/docs/mvp-plan.md)) depends on it: before this phase contacts were returned only inside `GET /api/v1/applications/:id`, one application at a time.

### 12.1 Query and DTOs

- [x] One query returns all recruiter contacts of the user's applications, scoped by owner in the query itself and ordered by `created_at`, then `id`. Each item is the existing contact representation plus `application` with `id`, `company`, `role` and `status`. The application's notes and user id are never read. No migration or new index: the existing indexes cover the filter and the join.
- [x] Unit tests for the scoping, the order, the selected fields and the mapping.

### 12.2 Endpoint and docs

- [x] `GET /api/v1/contacts` returns `{ items: [...] }`, with an empty list for a user without contacts.
  - The full list is returned without pagination, `note` included: the page needs all of it for its counts and client-side search, same as `GET /api/v1/board`. Accepted risk: the number of applications per user is not capped, so the response size is not either.
  - Contacts of rejected applications are included, because the people count in the mobile menu already includes them.
- [x] E2E tests: 401 without authentication, isolation between users, the order, contacts of rejected applications included, a constant number of SQL queries.
- [x] Technical docs updated.

## Out of scope for the MVP

Two items left this list. Deployment is done, see [docs/deployment.md](../../../docs/deployment.md). Rate limits and session IPs use the real client address: with `ORIGIN_SECRET` set, the API trusts `X-Forwarded-For` from the proxy, see [authentication.md, "Trusted proxy and origin secret"](./authentication.md#trusted-proxy-and-origin-secret).

- User-defined columns, server-side search and filters, archive.
- Next step reminders (BullMQ on the same Redis).
- Password change and reset, email verification.
- Listing and revoking active sessions, refresh token reuse detection.
- A per-email key for the login rate limit, so one account cannot be brute-forced from many IPs.
- Cleanup of expired sessions (today an expired session is deleted only when its refresh token is used).
- A per-user write limit or a cap on applications per user: today writes are limited only per client IP (100 requests per minute), so the total number of applications and contacts of one account is unbounded (contacts are capped at 20 per application).
- **Reminder:** when refresh token reuse detection or expired-session cleanup is implemented, first move session persistence (creating, rotating and deleting `sessions` rows) out of `AuthService` into a `SessionsService`, so `AuthService` only orchestrates. It already has 9 dependencies.
- A per-user cap on the number of applications, and per-user (instead of per-IP) throttling on authenticated write routes.
- Database timeouts: `lock_timeout`, `statement_timeout` and pool connection timeouts, with SQLSTATE `55P03` (lock not available) mapped to a retryable problem. Not part of the MVP phases, but planned as its own `fix/` or `chore/` branch rather than left out.
- License inventory: `pause@0.0.1`, a transitive dependency of `passport`, declares no license.
- AI vacancy matching, interview prep.
