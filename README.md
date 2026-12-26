# Job Tracker

A web app that keeps a job search organized: applications move across a kanban board through hiring stages.

## Overview

A job search quickly gets messy: dozens of vacancies, recruiters and deadlines spread across tabs and notes. Job Tracker keeps every application on one kanban board. Each application stores the company, the vacancy link, notes, recruiter contacts and the date of the next step. It is the first feature of a larger job-search helper.

The REST API is implemented. The web app (`apps/web`) is a skeleton for now: routing with placeholder pages, TanStack Query and a light Feature-Sliced Design structure checked by Steiger. The board and the other features come in the next phases.

## Features

- Register, log in and stay signed in with short-lived access tokens and rotating refresh tokens.
- Create, edit and delete job applications with a vacancy link, notes, next step date and label.
- One board with six fixed columns: `wishlist`, `applied`, `screening`, `interview`, `offer`, `rejected`.
- Move a card between columns or inside a column; `position` is recalculated and the status change is recorded in the status history, all in one transaction.
- Recruiter contacts per application (up to 20), and an API endpoint that lists the contacts of all applications.
- Per-user data isolation: every query is scoped to the authenticated user, and another user's application looks like a missing one (`404`).
- Errors follow RFC 9457 problem details.

## Tech stack

- **Backend:** Nest.js, TypeScript, PostgreSQL 17, TypeORM, Redis 7 (rate limiting), OpenAPI (Swagger UI)
- **Frontend:** React, TypeScript, Vite, React Router, TanStack Query, Radix UI, Lucide
- **Testing:** Vitest, Testing Library, MSW, Playwright
- **Tooling:** pnpm workspaces, Turborepo, oxlint, Steiger (Feature-Sliced Design checks), Docker Compose, GitHub Actions

## Getting started

### Prerequisites

- Node.js 24 (the version of the Docker image in `apps/api/Dockerfile`) and pnpm 12 (`packageManager` in `package.json`)
- Docker with Docker Compose
- GNU `make`. On Windows it comes with Git Bash or WSL, or install it with `choco install make`. Run `make` from Git Bash or WSL, not from `cmd.exe` or plain PowerShell.

### Run the full stack in Docker

```sh
pnpm install
cp apps/api/.env.example apps/api/.env   # then fill in the empty secrets
make up
```

`make up` builds and starts the API, PostgreSQL and Redis. The API listens on `http://localhost:3000`; the health check is `GET http://localhost:3000/api/v1/health`. The API does not run migrations on start, so run `make migrate` once to create the tables. Stop the stack with `make down`.

### Configure the environment

Copy `apps/api/.env.example` to `apps/api/.env`. Four values are empty on purpose and the API refuses to start until you set them: `POSTGRES_PASSWORD` and `REDIS_PASSWORD` (at least 16 characters) and `JWT_ACCESS_SECRET` (at least 32 characters). Generate them with `openssl rand -base64 24` (`openssl rand -base64 48` for the JWT secret). Every variable is described in [`apps/api/.env.example`](apps/api/.env.example).

### Develop with hot reload

```sh
make dev    # starts PostgreSQL and Redis in Docker, then the API and the web app on the host
make migrate
```

The API runs at `http://localhost:3000`. Swagger UI (OpenAPI) is served at `http://localhost:3000/api/docs` only when `NODE_ENV=development`, so it is not available in the Docker container, which always runs in production mode.

The web app runs at `http://localhost:5173`. Vite proxies `/api` to the API, so the browser sees one origin.

### Open the app on a phone

`make dev` serves the web app on localhost only. To open it from another device, stop `make dev` (it uses the same port), run `make infra`, then start each app in its own terminal:

```sh
pnpm dev:api                               # terminal 1
pnpm --filter @job-tracker/web dev:lan     # terminal 2
```

Open the `Network` URL that Vite prints (`http://<LAN IP>:5173`) on a phone on the same Wi-Fi. If it does not open, allow Node.js or TCP port 5173 through the computer's firewall.

Use this only on a trusted network: the traffic is unencrypted HTTP, anyone on the network can reach the dev server, and the dev proxy removes the `Secure` attribute from the refresh cookie, because phones drop `Secure` cookies over plain HTTP by IP.

## Scripts

Run `make help` to list the Makefile targets.

| Command                               | What it does                                               |
| ------------------------------------- | ---------------------------------------------------------- |
| `make up` / `make down` / `make logs` | Start, stop and follow the Docker stack                    |
| `make infra`                          | Start only PostgreSQL and Redis                            |
| `make dev`                            | `make infra`, then the API and the web app with hot reload |
| `make migrate`                        | Apply pending database migrations                          |
| `make migrate-revert`                 | Revert the last migration                                  |
| `make migration-generate name=<Name>` | Generate a migration from entity changes                   |
| `make db-reset`                       | Delete the local database and re-apply migrations (asks)   |
| `pnpm build`                          | Build all workspaces                                       |
| `make lint`, `make typecheck`         | Lint (oxlint, Steiger for the web app) and type check      |
| `pnpm format`, `pnpm format:check`    | Format with Prettier, or only check                        |
| `pnpm dev:api`, `pnpm dev:web`        | Run one app on the host                                    |

## Testing

- `pnpm test` (or `make test`) runs the unit tests of all workspaces (the API, the web app and the e2e helpers). They need no database.
- `make test-e2e` starts PostgreSQL and Redis, then runs the API end-to-end tests against the real services: endpoints, authentication, ownership checks, the move transaction and the error format.
- `make e2e` starts its own test-only PostgreSQL and Redis (`docker-compose.e2e.yml`, no env file needed), builds both apps, then runs the web end-to-end tests with Playwright: the built web app and API in Chromium (desktop and mobile viewports), covering sign-up, sign-in, session restore and sign-out. `make e2e-ui` opens the same suite in the Playwright UI. Before the first run, install the browser once with `pnpm --filter @job-tracker/e2e exec playwright install chromium`.

How the tests are organized is described in [`apps/api/docs/testing.md`](apps/api/docs/testing.md) and, for the web end-to-end suite, in [`apps/e2e/docs/e2e.md`](apps/e2e/docs/e2e.md). The web app unit tests use Vitest, Testing Library and MSW.

## Project structure

```text
apps/api/   Nest.js REST API (modules, migrations, unit and e2e tests, API docs)
apps/web/   React + Vite web app (Feature-Sliced Design layers: app, pages, widgets, features, entities, shared)
apps/e2e/   Playwright end-to-end tests of the web app and the API together
docs/       Project-level documentation
```

The API is split into feature modules in `apps/api/src`: `auth`, `users`, `applications` (with status history and recruiter contacts), `board`, plus shared `exceptions`, `throttling`, `health`, `logging` and `database` modules. PostgreSQL stores the data; Redis stores the rate limit counters.

## Documentation

- [Data model](docs/data-model.md): tables, relations and the ER diagram
- [Authentication flow](docs/authentication-flow.md): tokens, sessions and the request pipeline, with a link to the full reference
- [Position algorithm](docs/position-algorithm.md): how card positions stay dense when cards move
- [Web UI kit and theming](docs/web-ui-kit.md): design tokens, light and dark themes and the shared components
- [Applications API](apps/api/docs/applications.md), [Board API](apps/api/docs/board.md) and [Authentication API](apps/api/docs/authentication.md)
- [API error format](apps/api/docs/errors.md)
- [Testing the API](apps/api/docs/testing.md)
- [Web end-to-end tests](apps/e2e/docs/e2e.md)
- OpenAPI: Swagger UI at `/api/docs` in development
