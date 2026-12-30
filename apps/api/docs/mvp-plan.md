# MVP plan: backend

Last updated: 2026-12-30

This plan covers the backend of the Job Tracker MVP: phases 0–12, from infrastructure and error handling to the kanban board, recruiter contacts and documentation. All phases are done, so this file keeps only the task numbers, decisions, accepted limits and open items. The numbers are kept because code and docs cite them.

The [frontend plan](../../web/docs/mvp-plan.md) numbers its phases 11–20 on its own, so phases 11 and 12 here are not the frontend phases with the same numbers.

## Phase order

Each phase was one branch from an up-to-date `main` with one logical change.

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

- **Branch:** `chore/api-skeleton`. Setup is in the [README](../../../README.md).
- **Tasks:** 0.1 Configuration and cleanup; 0.2 HTTP baseline; 0.3 Database tooling; 0.4 Observability, health and Swagger

## 1. Docker (db, api, redis)

- **Branch:** `chore/docker-setup`. Running the API in Docker is described in [local-development.md](../../../docs/local-development.md).
- **Tasks:** 1.1 API image; 1.2 Compose stack; 1.3 Local development

## 2. Makefile

- **Branch:** `chore/makefile`. `make help` lists the targets; the Windows note is in the [README](../../../README.md).
- **Tasks:** 2.1 Targets; 2.2 Windows note

## 3. GitHub Actions

- **Branch:** `chore/ci`. The API tests in CI are described in [testing.md](./testing.md#ci), the deploy jobs in [deployment.md](../../../docs/deployment.md#deploy-pipeline).
- **Tasks:** 3.1 CI workflow; 3.2 Workflow hardening; 3.3 Docker build check; 3.4 Frontend checks

## 4. Error handling

- **Branch:** `feature/problem-details-errors`. The result is described in [errors.md](./errors.md).
- **Tasks:** 4.1 Global exception filter; 4.2 Domain exceptions; 4.3 Response format; 4.4 Postgres error mapping; 4.5 Swagger schema; 4.6 Unit and reachable-type e2e tests; 4.7 E2E for authentication errors; 4.8 E2E for forbidden and application-not-found; 4.9 E2E for service-unavailable

## 5. Authentication

- **Branch:** `feature/authentication`. The result is described in [authentication.md](./authentication.md), including the accepted trade-off that a taken email answers `409`.
- **Tasks:** 5.1 Users and sessions tables; 5.2 Access token; 5.3 Refresh token and rotation; 5.4 Endpoints (`/api/v1/auth`); 5.5 Guard and throttling; 5.6 Tests
- **Why the refresh token is hashed with SHA-256 (5.3),** not bcrypt or argon2: the token is 32 random bytes, so a fast hash is enough, and it lets the API find the session by an index.

## 6. Applications CRUD

- **Branch:** `feature/applications-crud`. The result is described in [applications.md](./applications.md), the schema in [data-model.md](../../../docs/data-model.md).
- **Tasks:** 6.1 Applications table; 6.2 Create endpoint; 6.3 Read, update and delete endpoints
- **The statuses are a fixed enum (6.1):** user-defined columns are out of scope for the MVP.

## 7. Kanban board, moving and status history

- **Branch:** `feature/kanban-board`. The result is described in [board.md](./board.md), [applications.md](./applications.md#move) and [position-algorithm.md](../../../docs/position-algorithm.md).
- **Tasks:** 7.1 Board query and board module; 7.2 Moving a card; 7.3 Status history; 7.4 Tests for the move flow

## 8. Recruiter contacts

- **Branch:** `feature/recruiter-contacts`. The result is described in [applications.md](./applications.md#recruiter-contacts).
- **Tasks:** 8.1 Contacts table and endpoints; 8.2 Contact count on the board

## 9. Documentation

- **Branch:** `docs/readme-mvp`
- **Tasks:** 9.1 README; 9.2 Technical docs

## 10. Dependabot

- **Branch:** `chore/dependabot`. The update rules and their reasons are in [`.github/dependabot.yml`](../../../.github/dependabot.yml), the image scan in [deployment.md](../../../docs/deployment.md#deploy-pipeline).
- **Tasks:** 10.1 Dependabot configuration; 10.2 Digest pinning; 10.3 Image scanning
- **Where images may be pinned (10.2):** only in a literal `FROM` line or a compose file. Dependabot does not reliably update an image inside an `ARG` default, and it does not update images in workflow `services` or action inputs. That is why the API e2e tests in CI use `docker-compose.e2e.yml`.

## 11. Logout by session

- **Branch:** `fix/api-logout-by-session`. Found in the security review of frontend task 13.5. The result is described in [authentication.md](./authentication.md#logout).
- **Tasks:** 11.1 Logout survives a rotated refresh token
- **Why the previous token hash is stored:** the alternative, a `<sessionId>.<secret>` token checked against the current hash, would still fail after a rotation, so the session id alone does not fix the race.
- **Accepted limit:** only one rotation back is covered.

## 12. Contacts list

- **Branch:** `feature/api-contacts-list`. The result, with the accepted risk of no pagination, is described in [applications.md](./applications.md#contacts-list).
- **Tasks:** 12.1 Query and DTOs; 12.2 Endpoint and docs
- **Contacts of rejected applications are included (12.2),** because the people count in the mobile menu already includes them.

## Out of scope for the MVP

- User-defined columns, server-side search and filters, archive.
- Next step reminders (BullMQ on the same Redis).
- Password change and reset, email verification.
- Listing and revoking active sessions, refresh token reuse detection.
- A per-email key for the login rate limit, so one account cannot be brute-forced from many IPs.
- Cleanup of expired sessions. Today an expired session is deleted only when its token is used for a refresh or a logout.
- **Reminder:** when refresh token reuse detection or expired-session cleanup is implemented, first move session persistence (creating, rotating and deleting `sessions` rows) out of `AuthService` into a `SessionsService`, so `AuthService` only orchestrates. It already has 8 dependencies.
- A per-user cap on the number of applications, and per-user throttling on authenticated write routes. Today application and contact writes are limited only per client IP (100 requests per minute), so the total number of applications and contacts of one account is unbounded (contacts are capped at 20 per application).
- Database timeouts: `lock_timeout` and `statement_timeout`, with SQLSTATE `55P03` (lock not available) mapped to a retryable problem. Planned as its own `fix/` or `chore/` branch. The connection timeout already exists (`DATABASE_CONNECT_TIMEOUT_MS`).
- License inventory: `pause@0.0.1`, a transitive dependency of `passport`, declares no license.
- AI vacancy matching, interview prep.
