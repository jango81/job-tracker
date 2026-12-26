# Testing the API

Last updated: 2026-12-27

How the API tests are organized and what they need to run. Entry points: `apps/api/vitest.config.e2e.ts` (e2e configuration) and `apps/api/test/setup/global-setup.ts` (e2e database provisioning).

## Test types

| Type | Files                            | Command                                                       | Needs                |
| ---- | -------------------------------- | ------------------------------------------------------------- | -------------------- |
| Unit | `apps/api/src/**/*.spec.ts`      | `pnpm test` (all workspaces) or `make test`                   | nothing              |
| E2E  | `apps/api/test/**/*.e2e-spec.ts` | `make test-e2e`, or `pnpm --filter @job-tracker/api test:e2e` | PostgreSQL and Redis |

Unit tests mock their collaborators. E2E tests boot the real Nest app with the production HTTP pipeline (`configureApp` from `apps/api/src/app.setup.ts`, through `apps/api/test/utils/create-test-app.ts`) and run against a **real PostgreSQL and Redis**.

## Running the e2e tests locally

1. Create `apps/api/.env` from `apps/api/.env.example` and fill in the empty secrets.
2. Run:

   ```sh
   make test-e2e
   ```

   This target first runs `make infra`, which starts only the `postgres` and `redis` containers (`docker compose --env-file apps/api/.env up -d --wait postgres redis`), and then `pnpm --filter @job-tracker/api test:e2e`.

   If PostgreSQL and Redis are already running (for example after `make infra` or `make dev`), `pnpm --filter @job-tracker/api test:e2e` runs the tests directly.

The Makefile needs GNU make and a POSIX shell (Git Bash or WSL on Windows).

## E2E environment

`apps/api/vitest.config.e2e.ts` builds the test environment:

- **Connection settings** (`POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`) come from the process environment first, then from `apps/api/.env`, then from CI-style fallbacks. Locally this means the tests use the same credentials as `make infra`.
- **Everything else is fixed**, so the tests behave the same everywhere: `NODE_ENV=test`, `LOG_LEVEL=silent`, a test `JWT_ACCESS_SECRET`, `CORS_ORIGIN=http://allowed.test`, and the two isolated databases below.

### Isolated databases

The e2e tests never touch development data on the same servers (constants in `apps/api/test/setup/e2e.constants.ts`):

| Store      | E2E target                                     | Development default           |
| ---------- | ---------------------------------------------- | ----------------------------- |
| PostgreSQL | database `job_tracker_e2e` (`E2E_POSTGRES_DB`) | `POSTGRES_DB` (`job_tracker`) |
| Redis      | logical database `1` (`E2E_REDIS_DB`)          | `REDIS_DB` (`0`)              |

`REDIS_DB` is a regular API setting (integer 0 to 15, default `0`, see `apps/api/.env.example`). It selects the Redis logical database of the shared client, so several environments can share one Redis server without mixing keys.

### Lifecycle

1. **Global setup** (`apps/api/test/setup/global-setup.ts`) runs once before all suites. It connects to the `postgres` maintenance database, creates `job_tracker_e2e` if it does not exist, and applies every migration from its TypeScript source (`MigrationLoader` in `apps/api/test/utils/migration-loader.ts`). It refuses to provision any database other than `job_tracker_e2e`. The PostgreSQL user therefore needs permission to create databases; the user created by the official `postgres` image has it.
2. **Before each test**, suites that use stored data (for example `auth.e2e-spec.ts`) call `TestInfrastructure.reset()` (`apps/api/test/utils/test-infrastructure.ts`): it truncates every entity table and runs `FLUSHDB` on the Redis test database. Its constructor throws unless the app is connected to `job_tracker_e2e` and Redis db `1`, so a misconfigured environment cannot wipe development data.
3. **No file parallelism:** the suites share one database and one Redis database, so `fileParallelism` is `false`.

Test helpers:

| Helper                                                         | Purpose                                                                                                                                                      |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/api/test/builders/user.builder.ts`, `session.builder.ts` | `buildUser`, `buildSession`: `User` and `Session` entities as loaded from the database, with sensible defaults                                               |
| `apps/api/test/builders/application.builder.ts`                | `buildApplication(overrides)`: an `Application` entity of the default test user, plus ids such as `APPLICATION_ID` and `OTHER_USER_ID`                       |
| `apps/api/test/utils/auth-cookie.ts`                           | Refresh cookie helpers                                                                                                                                       |
| `apps/api/test/utils/test-users.ts`                            | `registerUser(app, email)`: registers a user through the real API and returns its access token and id, so e2e tests act as an authenticated client           |
| `apps/api/test/utils/dto-validator.ts`                         | `DtoValidator.invalidProperties(dtoClass, body)`: validates a body like the global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`) for DTO unit tests |
| `apps/api/test/utils/seed-applications.ts`                     | `ApplicationSeeder`: inserts board columns directly with explicit `position` and a long-ago `updated_at`, and reads a column back as `<company>@<position>`  |
| `apps/api/test/utils/arrival-barrier.ts`                       | `ArrivalBarrier`: holds concurrent callers until all have arrived, so race tests exercise the race on every run                                              |
| `apps/api/test/utils/sql-query-counter.ts`                     | `SqlQueryCounter.count(action)`: returns how many SQL statements an action sends to the database, so tests can compare query counts                          |

### Where the move rules are tested

A rule is tested at one level (see the `backend-testing` skill). For `PATCH /applications/:id/move`:

- **Database suite** (`apps/api/test/database/board-position.e2e-spec.ts`) owns the positioning matrix: moves inside a column and to another one, clamping past the end, empty columns, dense positions, `updated_at` of shifted and moved cards, the no-op, and other users' cards untouched.
- **HTTP suite** (`apps/api/test/application-move.e2e-spec.ts`) owns the contract: the response shape, one happy-path move per kind (inside a column, to another column), status history rows, `updated_at` and history of a no-op, a repeated request, `401`, `400` and the identical `404` for a foreign or missing application. It does not repeat the positioning matrix.
- **Unit tests** (`applications.service.spec.ts`, `move-application.dto.spec.ts`) own the service orchestration and the request bounds (for example the position range 0..2147483647).

### Concurrency tests

- `apps/api/test/database/board-lock.e2e-spec.ts` runs two real transactions against `UsersService.lockForBoardChange`: a second board change of the same user is blocked (the second transaction sets a short `lock_timeout` and expects SQLSTATE `55P03`), while a session insert of the same user is not.
- `apps/api/test/applications.e2e-spec.ts` sends concurrent creates, and a concurrent create and delete, in one column, holding each request at the board lock with `ArrivalBarrier` until all have arrived (the barrier wraps `UsersService.lockForBoardChange`, which `BoardLockService.lock` calls), and checks that positions stay dense. See [applications.md](./applications.md#concurrency-the-per-user-board-lock).
- `apps/api/test/database/move-transaction.e2e-spec.ts` covers `PATCH /applications/:id/move` as one transaction. A failure is injected after the earlier steps of a cross-column move have run (closing the source gap, then writing the status history entry), and the test checks the 500 problem response and that both columns, every `updated_at` and `status_history` are exactly as seeded. It also sends concurrent moves in one column, concurrent moves between columns, and a move together with creates or a delete for the same user, each held at the board lock with `ArrivalBarrier`, and checks that every touched column stays dense (0..n-1) and no request fails. A further test makes the request that reached the lock first take it last and checks that the card's history is a consistent chain (each `fromStatus` equals the previous `toStatus`).

## CI

The `Unit and e2e tests` job in `.github/workflows/ci.yml` runs on pull requests and on pushes to `main`:

- **PostgreSQL** runs as a job service container (same image and digest as `docker-compose.yml`), with throwaway test-only credentials.
- **Redis** is started with `docker run` in a step before the e2e tests, because a service container cannot override the command and Redis needs `--requirepass`. Same image, digest and hardening as `docker-compose.yml`.
- The e2e step passes the matching `POSTGRES_USER`, `POSTGRES_PASSWORD` and `REDIS_PASSWORD`; there is no `.env` file in CI, so the remaining connection settings use the fallbacks from `vitest.config.e2e.ts`.

## Related docs

- [authentication.md](./authentication.md): the auth flow covered by `apps/api/test/auth.e2e-spec.ts`, `auth-guard.e2e-spec.ts` and `throttling.e2e-spec.ts`.
- [applications.md](./applications.md): the application endpoints covered by `apps/api/test/applications.e2e-spec.ts`, `apps/api/test/application-move.e2e-spec.ts`, `apps/api/test/application-history.e2e-spec.ts` and the database suites in `apps/api/test/database/`.
- [applications.md, "Contacts list"](./applications.md#contacts-list): `GET /api/v1/contacts`, covered by `apps/api/test/contacts.e2e-spec.ts`.
- [board.md](./board.md): `GET /api/v1/board`, covered by `apps/api/test/board.e2e-spec.ts` and the unit tests in `apps/api/src/board/`.
- [errors.md](./errors.md#testing): what the e2e tests check about the error format.
