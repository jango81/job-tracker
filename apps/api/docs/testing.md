# Testing the API

Last updated: 2026-12-30

How the API tests are organized and what they need to run. Entry points: `apps/api/vitest.config.e2e.ts` (e2e configuration) and `apps/api/test/setup/global-setup.ts` (e2e database provisioning).

## Test types

| Type | Files                            | Command                                                       | Needs                                                   |
| ---- | -------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------- |
| Unit | `apps/api/src/**/*.spec.ts`      | `pnpm test` (all workspaces) or `make test`                   | nothing                                                 |
| E2E  | `apps/api/test/**/*.e2e-spec.ts` | `make test-e2e`, or `pnpm --filter @job-tracker/api test:e2e` | PostgreSQL, Redis and S3-compatible storage (SeaweedFS) |

Unit tests mock their collaborators. E2E tests boot the real Nest app with the production HTTP pipeline (`configureApp` from `apps/api/src/app.setup.ts`, through `apps/api/test/utils/create-test-app.ts`) and run against a **real PostgreSQL and Redis**. The logo storage suite also runs against a **real S3-compatible service** (SeaweedFS).

## Running the e2e tests locally

1. Create `apps/api/.env` from `apps/api/.env.example` and fill in the empty secrets.
2. Run:

   ```sh
   make test-e2e
   ```

   This target first runs `make infra`, which starts the `postgres`, `redis` and `seaweedfs` containers (`docker compose --env-file apps/api/.env up -d --wait postgres redis seaweedfs`), and then `pnpm --filter @job-tracker/api test:e2e`.

   If the containers are already running (for example after `make infra` or `make dev`), `pnpm --filter @job-tracker/api test:e2e` runs the tests directly.

   The e2e suite can also run against the isolated test stack of `docker-compose.e2e.yml` (`docker compose -f docker-compose.e2e.yml up -d --wait`). That stack uses other host ports (PostgreSQL 15432, Redis 16379, SeaweedFS 18333) and its own S3 key and secret, so the ports and the storage values differ from the [E2E environment](#e2e-environment) fallbacks. Pass them explicitly in the environment, as the `env` block of the "API e2e tests" step in `.github/workflows/ci.yml` does. Values from the process environment win over `apps/api/.env`, and `apps/api/.env` wins over the fallbacks.

The Makefile needs GNU make and a POSIX shell (Git Bash or WSL on Windows).

## E2E environment

`apps/api/vitest.config.e2e.ts` builds the test environment:

- **Connection settings** (`POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`) come from the process environment first, then from `apps/api/.env`, then from fallbacks: `localhost` on the default ports 5432 and 6379, with the PostgreSQL user `test` and the two passwords of `docker-compose.e2e.yml`. Only the ports differ from that stack (15432 and 16379), so run it with those ports set explicitly. With an `apps/api/.env` the tests use its values; without one they use the fallbacks.
- **Storage settings** (`S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`) use the same order. A blank value counts as not set and falls through to the next source, because `.env.example` leaves the credentials empty. The storage fallbacks are the dev compose defaults (the `seaweedfs` service of `docker-compose.yml`: `http://localhost:8333` and key `job_tracker_local`), not the isolated e2e stack, whose key is `job_tracker_e2e`.
- **Everything else is fixed**, so the tests behave the same everywhere: `NODE_ENV=test`, `LOG_LEVEL=silent`, a test `JWT_ACCESS_SECRET`, `CORS_ORIGIN=http://allowed.test`, the two isolated databases below, and the logo bucket settings (`S3_REGION=us-east-1`, `S3_BUCKET=company-logos`, `S3_PUBLIC_URL` = the endpoint plus `/company-logos`).

### Logo storage in the e2e suite

Logo storage is **on** in the e2e suite: `apps/api/test/logo-storage.e2e-spec.ts` uploads to the real SeaweedFS and reads the file back without credentials. It checks the image type and the year-long cache, that the key is the SHA-256 of the bytes, that a repeated save gives the same key, and that an upload without credentials, a wrong secret and an unreachable endpoint are refused with the safe `LogoStorageError`. The suite deletes its object in `afterAll`.

A local run writes to the developer's own bucket, so the suite refuses to start unless the endpoint is `localhost` or `127.0.0.1`. The check is `LoopbackEndpointCheck` (`apps/api/test/setup/loopback-endpoint.check.ts`), called when `vitest.config.e2e.ts` loads, before any test. Its message names the variable and never the value. A developer's production storage settings in the shell or in `.env` therefore cannot receive test files.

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

- **PostgreSQL and Redis** come from `docker-compose.e2e.yml`, the stack of the web e2e suite, with throwaway test-only credentials. The images are pinned only in the compose files, where Dependabot updates them.
- **Object storage** is the SeaweedFS service of the same stack. The e2e step passes its `S3_ENDPOINT`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`, which must be loopback (see [Logo storage in the e2e suite](#logo-storage-in-the-e2e-suite)).
- The e2e step passes the matching `POSTGRES_PORT`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `REDIS_PORT` and `REDIS_PASSWORD`; there is no `.env` file in CI, so the remaining connection settings use the fallbacks from `vitest.config.e2e.ts`.

## Related docs

- [authentication.md](./authentication.md): the auth flow covered by `apps/api/test/auth.e2e-spec.ts`, `auth-guard.e2e-spec.ts` and `throttling.e2e-spec.ts`.
- [applications.md](./applications.md): the application endpoints covered by `apps/api/test/applications.e2e-spec.ts`, `apps/api/test/application-move.e2e-spec.ts`, `apps/api/test/application-history.e2e-spec.ts` and the database suites in `apps/api/test/database/`.
- [applications.md, "Contacts list"](./applications.md#contacts-list): `GET /api/v1/contacts`, covered by `apps/api/test/contacts.e2e-spec.ts`.
- [board.md](./board.md): `GET /api/v1/board`, covered by `apps/api/test/board.e2e-spec.ts` and the unit tests in `apps/api/src/board/`.
- [errors.md](./errors.md#testing): what the e2e tests check about the error format.
