# Job Tracker

A web app that keeps a job search organized: applications move across a kanban board through hiring stages.

## Overview

A job search quickly gets messy: dozens of vacancies, recruiters and deadlines spread across tabs and notes. Job Tracker keeps every application on one kanban board. Each application stores the company, the vacancy link, notes, recruiter contacts and the date of the next step. It is the first feature of a larger job-search helper.

![Board in the light theme: six stage columns with application cards, next step dates highlighted as overdue or due soon, a search field and filter chips](docs/images/board-light.png)

![The same board in the dark theme](docs/images/board-dark.png)

## Features

- Kanban board with six fixed stages: Wishlist, Applied, Screening, Interview, Offer and Rejected.
- Drag cards between and inside columns, or use the `Move` button with a keyboard or on a phone. The board updates at once; if the API reports an error, the card goes back and a retry is offered.
- Each move updates the stage, the card positions and the status history in one transaction.
- Next step dates highlighted as overdue or due within two days, with filters for both and a search by company or role.
- Create, edit and delete applications; a detail page with the vacancy link, notes, next step, recruiter contacts and status history.
- Contacts page that lists and searches the recruiters of all applications.
- Layouts for desktop and mobile, and light and dark themes that can follow the system setting.
- Accounts with short-lived access tokens and rotating refresh tokens. Every query is scoped to the signed-in user, and another user's application looks like a missing one (`404`).

## Tech stack

- **Backend:** Nest.js, TypeScript, PostgreSQL 17, TypeORM, Redis 7 (rate limiting), OpenAPI (Swagger UI)
- **Frontend:** React, TypeScript, Vite, React Router, TanStack Query, dnd kit, React Hook Form, Zod, Axios, Radix UI, Lucide, CSS Modules, light Feature-Sliced Design
- **Testing:** Vitest, Testing Library, MSW, Playwright
- **Tooling:** pnpm workspaces, Turborepo, oxlint, Steiger (Feature-Sliced Design checks), Docker Compose, GitHub Actions

## Getting started

### Prerequisites

- Node.js 24 (the version of the Docker image in `apps/api/Dockerfile`) and pnpm 12 (`packageManager` in `package.json`)
- Docker with Docker Compose
- GNU `make`. On Windows, install it with `choco install make` (Git Bash does not include it), or use WSL. Run `make` from Git Bash or WSL, not from `cmd.exe` or plain PowerShell.

### Install and configure

```sh
pnpm install
cp apps/api/.env.example apps/api/.env
```

Three values in `apps/api/.env` are empty on purpose, and the API refuses to start until you set them: `POSTGRES_PASSWORD` and `REDIS_PASSWORD` (at least 16 characters) and `JWT_ACCESS_SECRET` (at least 32 characters). Generate them with `openssl rand -base64 24` (`openssl rand -base64 48` for the JWT secret). `ORIGIN_SECRET` is optional and stays empty locally. Every variable is described in [`apps/api/.env.example`](apps/api/.env.example).

### Start the app

```sh
make migrate   # starts PostgreSQL and Redis in Docker, then creates the tables
make dev       # runs the API and the web app with hot reload; keeps the terminal busy
```

Open the web app at `http://localhost:5173` and create an account. Vite proxies `/api` to the API, so the browser sees one origin.

The API runs at `http://localhost:3000`, and Swagger UI (OpenAPI) at `http://localhost:3000/api/docs`. Swagger UI is served only when `NODE_ENV=development`, the value in `.env.example`.

Stop the apps with Ctrl+C, and the containers with `make down` (the data is kept).

### Run the API in Docker

`make up` builds and starts the production image of the API with PostgreSQL and Redis. It does not include the web app, so start that on the host:

```sh
make up
make migrate   # the API does not run migrations on start
pnpm dev:web   # http://localhost:5173
```

The health check is `GET http://localhost:3000/api/v1/health`. The container always runs in production mode, so it has no Swagger UI. `make up` and `make dev` both use port 3000: run `make down` before you switch to `make dev`.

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
| `make up` / `make down` / `make logs` | Start, stop and follow the Docker stack (no web app)       |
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
| `pnpm test`                           | Unit tests of all workspaces                               |
| `make test-e2e`                       | API end-to-end tests                                       |
| `make e2e`, `make e2e-ui`             | Web end-to-end tests with Playwright, or in its UI         |

## Testing

- **Unit tests:** `pnpm test` (or `make test`) runs the tests of all workspaces; they need no database. For one app, use `pnpm --filter @job-tracker/web test` or `pnpm --filter @job-tracker/api test`. The web tests cover components, hooks and pages with Vitest, Testing Library and MSW; `pnpm --filter @job-tracker/web test:watch` reruns them on change.
- **API end-to-end tests:** `make test-e2e` starts PostgreSQL and Redis, then tests the endpoints, authentication, ownership checks, the move transaction and the error format against the real services.
- **Web end-to-end tests:** `make e2e` starts its own test-only PostgreSQL and Redis (no env file needed), builds both apps and runs Playwright in Chromium with desktop and mobile viewports. It covers sign-up, sign-in and sessions, the board with search and filters, moving cards with rollback and retry, the application form, the detail page and the contacts page. `make e2e-ui` opens the same suite in the Playwright UI, and `make e2e-down` removes its containers.

Before the first web end-to-end run, install the browser once:

```sh
pnpm --filter @job-tracker/e2e exec playwright install chromium
```

More detail: [testing the API](apps/api/docs/testing.md) and [web end-to-end tests](apps/e2e/docs/e2e.md).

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
- [Frontend architecture](docs/frontend.md): routes, query keys, the optimistic move and the auth refresh flow
- [Web UI kit and theming](docs/web-ui-kit.md): design tokens, light and dark themes and the shared components
- [Applications API](apps/api/docs/applications.md), [Board API](apps/api/docs/board.md) and [Authentication API](apps/api/docs/authentication.md)
- [API error format](apps/api/docs/errors.md)
- [Testing the API](apps/api/docs/testing.md)
- [Web end-to-end tests](apps/e2e/docs/e2e.md)
- OpenAPI: Swagger UI at `/api/docs` in development
