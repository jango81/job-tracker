# 📌 Job Tracker

A web app that keeps a job search on one kanban board, from the first saved vacancy to the offer.

🌐 **Live demo:** [job-tracker-xi-ebon.vercel.app](https://job-tracker-xi-ebon.vercel.app)

> 💤 The demo server sleeps when nobody uses it, so the first load can take up to a minute. After that it responds normally.

## 👋 Overview

A job search gets messy fast: vacancies sit in browser tabs, recruiter names in chats and interview dates in notes. Job Tracker puts every application on a board and moves it through the hiring stages. Each application keeps the company, vacancy link, notes, recruiter contacts and next step date together. It is the first feature of a larger job-search helper.

![Board in the light theme: six stage columns with application cards, next step dates highlighted as overdue or due soon, a search field and filter chips](docs/images/board-light.png)

![The same board in the dark theme](docs/images/board-dark.png)

## ✨ Features

### 🙌 What you can do

- 📋 **Track applications** through six stages: Wishlist, Applied, Screening, Interview, Offer and Rejected.
- 👆 **Move cards** by dragging, or with the `Move` button from a keyboard or a phone.
- ⏰ **See what needs attention:** next steps that are overdue or due within two days are highlighted, and each group has a filter.
- 🔍 **Search** the board by company or role.
- 🪄 **Autofill from a link:** paste a vacancy link and a new application gets its company, role, notes and, when the page has one, the company logo to review before you save. This is optional and off until the server has an AI model key; the page text is sent to an external AI service.
- 📝 **Keep the details together:** notes, vacancy link, recruiters and the history of stage changes on one page, plus a searchable list of all contacts.
- 📱 **Use it on desktop or mobile**, in a light or dark theme that can follow the system setting.

### 🔧 How it is built

- 🔄 **Consistent moves.** The stage, the card positions and the status history entry are saved in one database transaction. A per-user lock makes board changes run one after another, so parallel requests cannot break the order.
- ⚡ **Optimistic board.** A card moves before the server answers. If the save fails, only that card goes back, with a retry button; other moves still being saved are kept.
- 🔑 **Session security.** The short-lived access token stays in memory. The refresh token is an `HttpOnly` cookie, is replaced on every use and is stored on the server only as a hash.
- 🔒 **Private data.** Every application belongs to one user. A request for someone else's gets the same `404` as one that does not exist.
- 🚦 **Rate limiting.** Limits are counted per client IP in Redis, with stricter ones for sign-in and sign-up.
- ✅ **Tested against real services.** End-to-end tests run on a real PostgreSQL and Redis, and the browser tests drive the built web app against the real API.

## 🧰 Tech stack

- 🐘 **Backend:** Nest.js 12, TypeScript, PostgreSQL 17, TypeORM, Redis 7, OpenAPI
- 🎨 **Frontend:** React 19, TypeScript, Vite, TanStack Query, dnd kit, React Router, React Hook Form, Zod, Radix UI, CSS Modules, light Feature-Sliced Design
- 🔬 **Testing:** Vitest, Testing Library, MSW, Playwright
- 📦 **Tooling:** pnpm workspaces, Turborepo, Docker Compose, oxlint, GitHub Actions
- 🌍 **Hosting:** Vercel (web), Render (API), Neon (PostgreSQL) and Upstash (Redis). CI migrates the database and deploys the API once the tests and builds pass.

## 🚀 Getting started

You need Node.js 24, pnpm 12, Docker with Docker Compose, and GNU `make`. On Windows, install `make` with `choco install make` and run the commands in Git Bash or WSL.

1. Install the dependencies and create the env file:

   ```sh
   pnpm install
   cp apps/api/.env.example apps/api/.env
   ```

2. Fill in the three empty secrets in `apps/api/.env`; the API does not start without them. The comments in the file describe every variable.

   | Variable                              | Generate with             |
   | ------------------------------------- | ------------------------- |
   | `POSTGRES_PASSWORD`, `REDIS_PASSWORD` | `openssl rand -base64 24` |
   | `JWT_ACCESS_SECRET`                   | `openssl rand -base64 48` |

   `ORIGIN_SECRET` is also empty; leave it that way for local runs. The `LLM_*` variables are optional: autofill stays off without `LLM_API_KEY`, and needs `LLM_BASE_URL` and `LLM_MODEL` with it.

3. Create the tables and start the apps:

   ```sh
   make migrate   # starts PostgreSQL, Redis and the logo storage in Docker, then applies the migrations
   make dev       # runs the API and the web app with hot reload
   ```

4. Open `http://localhost:5173` and create an account. The API docs (Swagger UI) are at `http://localhost:3000/api/docs`.

Stop the apps with Ctrl+C and the containers with `make down`; the data is kept.

To run the API as a Docker container or open the app on a phone, see [Local development](docs/local-development.md).

## 📜 Scripts

| Command                       | What it does                                                       |
| ----------------------------- | ------------------------------------------------------------------ |
| `make dev`                    | Start PostgreSQL, Redis, the logo storage, the API and the web app |
| `make down`                   | Stop the containers                                                |
| `make migrate`                | Apply pending database migrations                                  |
| `pnpm build`                  | Build all workspaces                                               |
| `pnpm lint`, `pnpm typecheck` | Run the linters, check the types                                   |
| `pnpm format`                 | Format the code with Prettier                                      |
| `pnpm test`                   | Run the unit tests                                                 |
| `make test-e2e`, `make e2e`   | Run the API or the browser end-to-end tests                        |

`make help` lists the rest.

## 🧪 Testing

- **Unit tests** (`pnpm test`) cover services, components, hooks and pages. They need no database.
- **API end-to-end tests** (`make test-e2e`) check the endpoints, authentication, ownership and the move transaction. They need `apps/api/.env`.
- **Browser end-to-end tests** (`make e2e`) run the main user flows in Chromium at desktop and mobile sizes. They start their own databases and need no env file.

Install the browser once before the first `make e2e`:

```sh
pnpm --filter @job-tracker/e2e exec playwright install chromium
```

More detail: [testing the API](apps/api/docs/testing.md) and [browser tests](apps/e2e/docs/e2e.md).

## 📁 Project structure

```text
apps/api/   Nest.js REST API, database migrations and API tests
apps/web/   React web app
apps/e2e/   Playwright tests of the web app and the API together
docs/       Project documentation
```

## 📚 Documentation

- [Data model](docs/data-model.md): tables, relations and the ER diagram
- [Position algorithm](docs/position-algorithm.md): how cards keep their order when they move
- [Authentication flow](docs/authentication-flow.md): tokens, sessions and refresh
- [Frontend architecture](docs/frontend.md): layers, routes, caching and the optimistic move
- [UI kit and theming](docs/web-ui-kit.md): design tokens, themes and shared components
- [Local development](docs/local-development.md): the API in Docker, the app on a phone
- [Deployment](docs/deployment.md): production setup, deploy pipeline and rollback
- API reference: [applications](apps/api/docs/applications.md), [board](apps/api/docs/board.md), [vacancy extraction](apps/api/docs/vacancy-extraction.md), [authentication](apps/api/docs/authentication.md) and [error format](apps/api/docs/errors.md)
