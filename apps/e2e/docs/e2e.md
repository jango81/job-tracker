# Web e2e tests (Playwright)

Last updated: 2026-12-30

The e2e suite runs the real app in a browser: the built web app, the built api, PostgreSQL and Redis, with no mocks. It is a workspace package of its own (`@job-tracker/e2e`), because it tests both apps together: it may read files of `apps/api` and `apps/web`, while the web app never reads files of the api. Entry points:

- [`apps/e2e/playwright.config.ts`](../playwright.config.ts): projects, workers, web servers, rate-limit budget
- [`apps/e2e/support/`](../support): environment, database helper, fixtures, form helper, app shell helper, application helper, contact helper (`contacts.ts`), board helpers (`board.ts`), the wait for a save (`saves.ts`), the `500` answer (`problem-details.ts`), the stubs of vacancy extraction (`extraction.ts`)
- [`apps/e2e/specs/hosting.spec.ts`](../specs/hosting.spec.ts) and [`apps/e2e/specs/csp-guard.spec.ts`](../specs/csp-guard.spec.ts): the production headers, and the proof that the CSP collector works
- [`apps/e2e/specs/auth/`](../specs/auth) and [`apps/e2e/specs/app-shell.spec.ts`](../specs/app-shell.spec.ts), [`apps/e2e/specs/board.spec.ts`](../specs/board.spec.ts), [`apps/e2e/specs/board-load.spec.ts`](../specs/board-load.spec.ts), [`apps/e2e/specs/board-move.spec.ts`](../specs/board-move.spec.ts), [`apps/e2e/specs/application-form.spec.ts`](../specs/application-form.spec.ts), [`apps/e2e/specs/application-detail.spec.ts`](../specs/application-detail.spec.ts), [`apps/e2e/specs/contacts.spec.ts`](../specs/contacts.spec.ts), [`apps/e2e/specs/vacancy-autofill.spec.ts`](../specs/vacancy-autofill.spec.ts), [`apps/e2e/specs/company-logo.spec.ts`](../specs/company-logo.spec.ts): the specs

## Commands

Run them from the repository root, in Git Bash or WSL (see the Makefile header).

| Command                                   | What it does                                                                                         |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `make e2e`                                | Starts the e2e containers (`make e2e-up`), builds the api and the web app with turbo, runs the suite |
| `make e2e-ui`                             | Same infra and builds, then opens the suite in the Playwright UI mode                                |
| `make e2e-up`                             | Starts the test-only PostgreSQL, Redis and SeaweedFS (`docker-compose.e2e.yml`)                      |
| `make e2e-down`                           | Stops and removes them; their data lives in memory and is gone                                       |
| `pnpm --filter @job-tracker/e2e test:e2e` | Runs the suite only; PostgreSQL and Redis must be running and both apps must be built                |

`make test-e2e` is a different suite: the api e2e tests (Vitest), described in [`apps/api/docs/testing.md`](../../api/docs/testing.md).

The turbo task `@job-tracker/e2e#test:e2e` in [`turbo.json`](../../../turbo.json) depends on `@job-tracker/api#build` and `@job-tracker/web#build`, is never cached, and passes `CI`, `PLAYWRIGHT_*`, `PWDEBUG` and `DEBUG` through to Playwright. No connection settings are passed: they are hardcoded in `e2e-env.ts`. The two builds are named in `turbo.json` instead of listing the apps as workspace dependencies: `lint`, `typecheck` and `test` run `^build` first, so workspace dependencies would build both apps for checks that do not need them.

### First run

Install the Chromium build that matches the pinned `@playwright/test` version once per machine (and again after a Playwright upgrade):

```sh
pnpm --filter @job-tracker/e2e exec playwright install chromium
```

The suite needs no env file: `apps/api/.env` is not required and never read. It runs against its own PostgreSQL and Redis containers from [`docker-compose.e2e.yml`](../../../docker-compose.e2e.yml), which `make e2e` starts (`make e2e-up`). They are separate from the `make dev` containers and can run at the same time.

The same file also starts SeaweedFS, the S3 storage for company logos. Only the api e2e tests use it: `e2e-env.ts` leaves the `S3_*` settings empty, so logos are off in this suite.

## Architecture

```text
Playwright (2 workers, Chromium; the `rate-limit` project runs on 1)
   |  baseURL http://localhost:4173
   v
vite preview :4173  -- /api proxy (API_PROXY_TARGET) -->  api (node dist/main.js) :3100
                                                            |               |
                                                            v               v
                                         PostgreSQL job_tracker_web_e2e   Redis DB 2
                                                                          (throttler counters)
fixtures.ts -- flushdb before each test ------------------------------->  Redis DB 2
```

## Stack and ports

Both servers are started by the `webServer` entries of [`playwright.config.ts`](../playwright.config.ts), with `reuseExistingServer: false`, so a run never attaches to a dev server.

| Server           | Command                                              | Port | Ready check                           |
| ---------------- | ---------------------------------------------------- | ---- | ------------------------------------- |
| api (`apps/api`) | create database, run migrations, `node dist/main.js` | 3100 | `http://localhost:3100/api/v1/health` |
| web (`apps/web`) | `pnpm exec vite preview --port 4173 --strictPort`    | 4173 | `http://localhost:4173`               |

- The ports differ from development (api 3000, web 5173), so the suite can run while `make dev` is up.
- `vite preview` serves the production build and reuses `server.proxy` from [`apps/web/vite.config.ts`](../../web/vite.config.ts). The proxy target comes from `API_PROXY_TARGET` (read when Vite starts, not bundled), which the config sets to `http://localhost:3100`. The browser sees one origin, as in production.
- Every browser-facing URL uses `localhost`, never `127.0.0.1` (only the database connections use `127.0.0.1`; the browser never sees them). The api gets `CORS_ORIGIN=http://localhost:4173` and the refresh cookie belongs to the host the browser used; mixing the two host names would make a different origin and a different cookie host, and the session would break.
- Every setting of the run is hardcoded in [`e2e-env.ts`](../support/e2e-env.ts): the connection settings, the e2e database and Redis index, a test-only JWT secret and the other api settings. These are throwaway test-only values for the e2e containers, not secrets. None is read from the shell or from an env file.
- The servers get them through the `env` option of their `webServer` entry: `apiEnv()` and `webEnv()`. Playwright adds `env` on top of the shell's variables, and `env` wins, so a shell export such as `POSTGRES_HOST` cannot change the run. `apiEnv()` sets every variable the api reads; when the api gets a new variable, add it there too (`e2e-env.test.ts` fails until you do).
- The running api does not read `apps/api/.env`: with `NODE_ENV=test` its config module sets `ignoreEnvFile` ([`app.module.ts`](../../api/src/app.module.ts)).
- The migration step does not read `apps/api/.env` either: the TypeORM CLI data source ([`data-source.ts`](../../api/src/database/data-source.ts)) loads `.env` only when `NODE_ENV` is not `test`.
- [`e2e-env.test.ts`](../support/e2e-env.test.ts) (Vitest, run by `pnpm test`) checks that the hardcoded values match `docker-compose.e2e.yml`, that the hosts are local, and that `apiEnv()` sets every variable of the api's env schema ([`env.validation.ts`](../../api/src/config/env.validation.ts)).

## Database and Redis

| Store      | e2e suite (web)                                          | api e2e suite     | Development |
| ---------- | -------------------------------------------------------- | ----------------- | ----------- |
| PostgreSQL | `job_tracker_web_e2e` (e2e container, `127.0.0.1:15432`) | `job_tracker_e2e` | from `.env` |
| Redis DB   | `2` (e2e container, `127.0.0.1:16379`)                   | `1`               | `0`         |

The web suite does not share the api e2e database or Redis index: the api e2e suite truncates `job_tracker_e2e` and the web fixtures flush their Redis index, so running both on one machine would break each other.

The `redis` fixture flushes only index 2. It compares `E2E_REDIS_DB` with the literal `2` and throws for any other value, with a message that names database 0 (development data) and database 1 (the api e2e suite). The literal is deliberate: changing the constant alone cannot move the flush to another index.

### Local infrastructure only

The suite creates a database, runs migrations and flushes a Redis index, so it must never reach a shared or remote server. The hosts are hardcoded as `127.0.0.1` in [`e2e-env.ts`](../support/e2e-env.ts) and cannot be changed from the shell; `e2e-env.test.ts` fails if they are not local. The e2e containers bind their ports to `127.0.0.1` only (the same address, so name resolution plays no part), and their data lives in memory, capped at 512 MB for PostgreSQL (`make e2e-down` deletes it).

### Creating and migrating the database

The api `webServer` command (cwd `apps/api`) runs three steps joined with `&&`:

1. `node ../e2e/support/create-database.ts` ([source](../support/create-database.ts)): fails with "Run pnpm build first" when `apps/api/dist/main.js` is missing, accepts only a plain identifier as the name, then creates `job_tracker_web_e2e` through the `postgres` maintenance database if it does not exist. The TypeORM CLI cannot create a database, hence this script. With `docker-compose.e2e.yml` the database already exists (the container creates it from `POSTGRES_DB`), so the script is a fallback for a PostgreSQL that was started some other way and a clear "build first" check.
2. `pnpm exec typeorm migration:run -d dist/database/data-source.js`: applies the api migrations with the same env.
3. `node dist/main.js`: starts the api.

This is not done in a Playwright `globalSetup`, because Playwright starts the `webServer` entries before `globalSetup`; the api would start against a missing or unmigrated database. The database is kept between runs; every test creates its own user, so old rows do not matter.

## Fixtures

Specs import `test` and `expect` only from [`support/fixtures.ts`](../support/fixtures.ts).

| Fixture           | Scope      | What it does                                                                                                                                                                                                   |
| ----------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `redis`           | worker     | ioredis client for Redis DB 2; throws unless the index is exactly 2                                                                                                                                            |
| `cspViolations`   | test, auto | Collects the Content Security Policy violations that the pages of the test report; the test fails at its end when there is one (see [Content Security Policy](#content-security-policy))                       |
| `resetRateLimits` | test, auto | `flushdb` before every test, so the throttler counters start at zero                                                                                                                                           |
| `credentials`     | test       | A fresh `e2e-<uuid>@example.test` email and the shared e2e password; the account is not created                                                                                                                |
| `user`            | test       | Registers `credentials` with `page.request` (expects `201`) and checks that the `refresh_token` cookie (path `/api/v1/auth`) is in the browser context. Also gives the `accessToken` for api calls of the test |

`page.request` shares the cookie jar of the page, so the first page load of a test with `user` restores the session from the refresh cookie. A test that must start signed out calls `context.clearCookies()` first (see [`sign-in.spec.ts`](../specs/auth/sign-in.spec.ts)). [`auth-form.ts`](../support/auth-form.ts) fills the email and password fields by label.

### App shell helper

On the mobile layout the account (the email and Sign out) and the page links are in the mobile menu, and the sidebar that holds them on desktop is hidden. [`app-shell.ts`](../support/app-shell.ts) hides that difference:

- `usesMobileMenu(page)` decides by the viewport width (below 768 px), not by whether an element is visible.
- `openAppMenu(page)` opens the menu on the mobile layout and does nothing on desktop.
- `accountRegion(page)` opens the menu when needed and returns the region that holds the account: the `Menu` dialog on mobile, the `complementary` sidebar on desktop. Locators inside it match one element. Call it again after a `reload`, because a reload closes the menu.

[`app-shell.spec.ts`](../specs/app-shell.spec.ts) covers the navigation to Contacts and that the page never scrolls sideways on both projects, and on mobile the menu closing after a navigation, by a swipe and by a press on the scrim; on desktop it checks that the menu button is hidden. Each test loads the board once.

[`board-load.spec.ts`](../specs/board-load.spec.ts) answers `GET /board` with a `500` (`fulfillInternalError` from [`problem-details.ts`](../support/problem-details.ts)) until the error shows, then lets the request through: pressing Try again loads the board and moves the focus to the heading. It loads the page once, on both projects.

### Board data

[`applications.ts`](../support/applications.ts) creates applications through the api: `createApplications(page, user, [...])` sends one `POST /applications` per item with the access token of the `user` fixture, in order, because each one goes to the end of its column. An item can set the next step with `nextStepAt` and `nextStepLabel`, and also `notes` and `vacancyUrl`. The helper returns the ids of the created applications in the same order, so a spec can open `/applications/<id>` or `/applications/<id>/edit`.

[`board.spec.ts`](../specs/board.spec.ts) covers the empty board of a new user and the next-step filter chips on both projects. On desktop it also covers each application in its column with its next-step label, and the search field together with a filter chip; on mobile, the stage tabs, a swipe between stages and the search layer of the top bar (the search field of the board is hidden there while it is empty). The swipe test (mobile only) starts a swipe on a card, sends it left to Screening and back to Applied with real touch events, and checks that the card did not open: the URL keeps the stage. The next-step labels depend on the date, so the spec fixes the browser's `Date` with `page.clock.setFixedTime` and its time zone with `timezoneId: 'UTC'`, and the expected labels are literals. The api keeps the real time. Each test loads the board once.

[`board-move.spec.ts`](../specs/board-move.spec.ts) covers moving cards. On desktop: a mouse drag to another stage, a reorder inside one stage, a move with the `Move` button using the keyboard, and a failed move with its rollback and Retry. On mobile: a move with the `Move` button and the stage picker. Every test ends with a reload that checks the saved place, so it loads the page twice. The helpers are in [`board.ts`](../support/board.ts):

- `saveMove` runs the step that sends the move and waits for a successful `PATCH .../move` response. Without this wait, the reload could come before the save. It uses `saveRequest` from [`saves.ts`](../support/saves.ts), which does the same for any `POST`, `PATCH` or `DELETE`, by method and path, and fails after 10 seconds when nothing is sent.
- `stageOnBoard` returns the cards of a stage on both layouts: the column on desktop, or the tab panel on mobile, after it opens the stage tab. The form and detail specs use it.
- `dragCardWithMouse` waits for the dnd kit announcement that names the expected slot before it releases the mouse, so the card drops on the slot the test chose.
- `swipe` moves a finger from one point to another with real touch events (`Input.dispatchTouchEvent` through a CDP session, detached afterwards) in 8 steps, 40 ms apart. A fast flick makes Chromium swallow the next tap, even without the app's code, so the steps are not fast. `pointIn` gives the start point on a card.

The failed-move test answers the move with `fulfillInternalError` and holds the board load that follows. While it is held, only the local rollback can put the card back, so the test does not pass just because the board was loaded again.

### Application form

[`application-form.spec.ts`](../specs/application-form.spec.ts) covers the create and edit form. All tests run on both projects, except two: the Cancel test is desktop only, because on mobile Cancel is in the header, above the summary, and the top bar test is mobile only, because the desktop layout has no top bar.

- Create an application in a chosen stage, see its role on the detail page and find it on the board in that stage.
- Required-field and link errors: no request is sent until they are fixed, then one save.
- Edit an application and see the change on the detail page, again after a reload, and then on the board. The board is opened with the Back to board link, so it adds no page load.
- A half-typed next step date is rejected, nothing is sent, and the saved next step is still there after a reload.
- After a failed submit on a half-typed date, clear the date and click `Add to board`: the form saves. The same with Cancel (desktop only): the board opens.
- Notes is partly under the sticky action bar and gets the focus with Shift+Tab: it scrolls wholly above the bar.
- Notes is partly under the sticky action bar and gets the focus from a mouse press: the page does not scroll, neither during the press nor right after the release.
- Role is partly under the sticky top bar and gets the focus with Tab (mobile only): it scrolls below the top bar.

The spec sets `locale: 'en-US'`, because it types into the segments of the native date input in the order month, day, year, and `timezoneId: 'UTC'`, because it compares the saved date as a calendar date in UTC. A half-typed date sets `validity.badInput` only in a real browser; jsdom never does. Each test loads at most 2 pages.

The two tests that clear a half-typed date protect against a lost click: the blur of the date could remove the error summary and move the footer between mouse down and mouse up. `pressAndHoldOn` presses the mouse on the button, waits for two animation frames so that the blur handler and the React update can finish, and checks that the button did not move and the summary is still visible. The test then releases the mouse. A plain `click()` releases the mouse right after the press, usually before the layout moves, so it would hide the bug.

The three tests in `sticky bars and keyboard focus` shorten the window to 560 px so that the form scrolls, and first scroll the field until a bar covers part of it. A browser does not scroll a partly visible field on focus, so without the focus handler of the form the field would stay under the bar. The two keyboard tests compare the box of the field with the box of the bar itself, because a covered field still counts as visible. The press test compares the scroll position of the page before the press, while the mouse is held and after the release, because the handler must skip a focus that comes from a press.

### Application detail

[`application-detail.spec.ts`](../specs/application-detail.spec.ts) covers the detail page. All eight tests run on both projects, and every test but the formatted notes and the layout one checks the result after a reload:

- Reschedule the next step with a quick pick: the time is kept and the new date shows.
- Mark the next step done: the card offers to add one.
- Edit the notes.
- Formatted notes with a long word: bold labels, list items without their markers and the blank lines around the list show, the page does not scroll sideways, and Edit notes shows the raw text.
- Add a contact, rename it and delete it. The email added first is still there after the rename.
- Change the stage: the status history has the new entry first, marked as current.
- Delete the application: the board opens at its stage without the card.
- Layout with a long vacancy link: the page does not scroll sideways. On desktop Recruiter contacts is to the right of Notes and the stage badge shows; on mobile there is one column with the match card last, and the badge is hidden.

The `mobile` project is a touch device, so the stage select there is the native `<select>`: the spec chooses with `selectOption` and checks its value, while on desktop it opens the list. The system picker of a real phone is not covered. The saves wait with `saveRequest`, or `saveMove` for the stage. The two next-step tests fix the browser's `Date`; dates written by the server are never checked.

The contact test of this spec (the Recruiter contacts block) loads the page 3 times, the most a test may do (see [Rate limits](#rate-limits)). The others load it once or twice. The contacts page spec is described in [Contacts page](#contacts-page).

### Contacts page

[`contacts.spec.ts`](../specs/contacts.spec.ts) covers the contacts page and its use of the app. Each test seeds its data through the api: `createApplications` for two applications and `createContact` ([`contacts.ts`](../support/contacts.ts)) for three contacts, Jane Recruiter linked to both applications and Mia Laine to Nimbus Labs. The tests cover:

- The list on both projects: the rows of two applications, the subtitle "3 people across 2 applications" (one row per contact and application), and search that narrows the rows and keeps the subtitle.
- A row opens its detail, and the application link in the detail opens that application.
- A stage move made in the app (the `Move` button on the board, opened from the app navigation) shows on the contacts page afterwards. The page is not reloaded, so the cache refresh after the move is what the test checks.
- Add contact opens the picker of applications and the chosen one opens its page.
- On the mobile project only (`test.describe` with a skip for the desktop project): a pick shows the detail alone, the back control returns to the list with focus on the row, and a contact found in the mobile search opens its detail.
- On the mobile project: the page never scrolls sideways, checked on the list, on the mobile detail and on the search result.
- At tablet widths, on the desktop project only (`test.describe` with a skip for the mobile project): at 831px the list shows alone with a table wider than 500px, a pick shows the detail alone, and the back control returns to the list with focus on the row, with no sideways scroll at any step. At 1249px the table and the first contact's detail show together, and after a resize to 1248px only the list shows.

Each test loads the page once or twice, and the moves and the navigation inside the app load nothing, so the test stays within the refresh budget.

### Vacancy autofill

[`vacancy-autofill.spec.ts`](../specs/vacancy-autofill.spec.ts) covers autofill of the create form, on both projects. The e2e api runs with blank `LLM_*` settings, so the first test uses the real answer: the feature is `disabled` and there is no Autofill button. The others turn it on in the browser with `page.route` stubs of the two extraction endpoints ([`extraction.ts`](../support/extraction.ts)), so no model and no vacancy site is called; every other request reaches the real api. They fill from a link and save, keep typed text and offer the found value with Use this and Undo, save by hand after a failure, cancel a running request, and say when the API left some details out of Notes (the stub answers with `notesShortened: true`; the notice goes away with Undo). The states are checked for no sideways scroll, which the `mobile` project does at 390 px. Each test loads the page once or twice.

### Content Security Policy

`vite preview` sends the headers of [`apps/web/vercel.json`](../../web/vercel.json) (the file Vercel reads), so every e2e page runs under the production CSP: no `unsafe-eval`, and inline scripts only with the hash of the one in `index.html`. The `cspViolations` fixture collects the `securitypolicyviolation` events of all pages of a test, and the test fails at its end when there is one. A new inline script, a font inlined as a `data:` URL or an `eval` shows up as a failing test, not as a console message. To fix one, change the code or the build, not the CSP.

Company logos follow the same rule. Logo storage is off in this suite, so the specs stub the logos: a draft logo comes in the extraction answer as a `data:image/webp` URL, and a saved logo on a board card is set to the address that `img-src` of [`apps/web/vercel.json`](../../web/vercel.json) allows (read from that file by `productionLogoAddress()` in [`company-logos.ts`](../support/company-logos.ts)). The browser serves the picture for every request to the storage host, so nothing reaches the real storage. The specs check that the image decodes (`naturalWidth > 0`), and the shared `cspViolations` fixture fails any test whose logo is blocked.

[`csp-guard.spec.ts`](../specs/csp-guard.spec.ts) is a normal test. Its last action makes the page run a script that the CSP blocks; it then calls `settleCspReports(context)` from the fixtures and asserts once, without polling, that `cspViolations` holds exactly one entry with `script-src`, and clears it. That proves the collector records a violation caused by the last action. The helper gives each open page one macrotask before the check, so queued reports arrive first (pages that closed or navigated are skipped). The fixture teardown calls the same helper before its check. `test.fail` is not used: it would also pass when the test fails for another reason. [`hosting.spec.ts`](../specs/hosting.spec.ts) checks the document headers, a direct open of `/contacts`, the 404 of a missing asset (with the security headers and without the `immutable` cache rule), the `immutable` cache rule of the hashed assets, the health route (404 for `/api/v1/health`, the liveness route still reaches the api) and that the API proxy answers without the page's policies (the API keeps its own Helmet headers). Preview runs the `routes` of vercel.json itself (`apps/web/vite-hosting-headers.ts`), so these checks cover the preview server. What only Vercel does (the platform applying the routes, the proxy secret header, the deployment branches, the cache of a missing asset on the edge) is checked on a real deployment, not here.

## Rate limits

The api throttles per client IP and per minute ([`throttling.constants.ts`](../../api/src/throttling/throttling.constants.ts)): register 5, login 5, refresh 10, logout 10. All e2e traffic comes from one IP through the preview proxy, so each route has one shared budget for the whole run. The api limits are not changed for tests.

Because the fixture flushes Redis before each test, a counter holds only the calls of the tests running right now. With `W` workers, keep for every route:

```text
W x max-calls-per-test(route) <= limit(route)
```

The budget uses the largest number of calls per test that the specs make (measured with one worker on desktop and mobile). The refresh row uses 3: the contacts test of [`application-detail.spec.ts`](../specs/application-detail.spec.ts) loads the page 3 times, and [`multi-page.spec.ts`](../specs/auth/multi-page.spec.ts) asserts the same ceiling. With 2 workers that is 2 x 3 = 6 of the 10 allowed.

| Route    | Limit | Max calls per test (measured)    | Budget used | With `W = 2` |
| -------- | ----- | -------------------------------- | ----------- | ------------ |
| refresh  | 10    | 3 (application detail, contacts) | 3           | 6            |
| login    | 5     | 1 (`desktop`, `mobile`)          | 1           | 2            |
| register | 5     | 1                                | 1           | 2            |
| logout   | 10    | 1                                | 1           | 2            |

The `rate-limit` test is the exception: it sends 6 login requests on purpose (5 failed ones through `page.request`, then the form submit, which the api refuses with `429`). It is not covered by the `W` formula; it runs alone, as described below.

Rules that follow:

- `workers: 2` is set at the top level of the config. Raising it, or writing a test with more calls, means re-checking this table and the comment in `playwright.config.ts`.
- The `rate-limit` project has `workers: 1`. With `--repeat-each`, two copies of its test on two workers would share one login counter, and the second copy would hit the limit early. This was reproduced before the fix: 2 of 3 runs failed with `Expected 401, Received 429`.
- Every load of a protected page calls refresh, so page loads (`goto`, `reload`, new pages in the same context) count against the refresh budget. Keep each test at 3 page loads or fewer.
- [`rate-limit.spec.ts`](../specs/auth/rate-limit.spec.ts) deliberately exhausts the login limit (5 failed logins through `page.request`, then the form shows the `429` alert). It runs in its own `rate-limit` project, which the `desktop` and `mobile` projects ignore. `dependencies: ['desktop', 'mobile']` makes it run after them, so the counters are not shared with their tests.

## Projects

| Project      | Device                             | Workers | Specs                        |
| ------------ | ---------------------------------- | ------- | ---------------------------- |
| `desktop`    | Desktop Chrome, 1440x960           | 2       | all but `rate-limit.spec.ts` |
| `mobile`     | Pixel 7 (Chromium, touch), 390x844 | 2       | all but `rate-limit.spec.ts` |
| `rate-limit` | Desktop Chrome, 1440x960           | 1       | `rate-limit.spec.ts` only    |

Firefox and WebKit are not part of the suite.

### Checking for flakiness

Run these from `apps/e2e`, once after a change that touches the auth flow or the fixtures:

```sh
pnpm exec playwright test --project=desktop --project=mobile --repeat-each=3
pnpm exec playwright test --project=rate-limit --no-deps --repeat-each=3
```

Why two commands: `--repeat-each` is not applied to dependency projects. `desktop` and `mobile` are dependencies of `rate-limit`, so a plain `pnpm exec playwright test --repeat-each=3` repeats only the rate-limit test. The first command repeats the `desktop` and `mobile` tests. The second repeats the rate-limit test on its own; `--no-deps` stops Playwright from running `desktop` and `mobile` first.

A failing `desktop` or `mobile` test stops `rate-limit` from running. Playwright then reports the rate-limit test as "did not run" in the summary, not as skipped and not as passed, and the run exits non-zero. Read the summary line; a green run has no "did not run" count.

## Selectors and waiting

- Find elements by role, label and text: `getByRole`, `getByLabel`, `getByText`. Use the exact UI texts (for alerts, `{ exact: true }` inside `getByRole('alert')`). Add a `data-testid` only for an element with no accessible name; the current specs use none.
- No fixed waits (`waitForTimeout`). Rely on auto-waiting web-first assertions such as `toBeVisible()`, `toHaveURL()` and `toHaveValue()`.
- Create test data through the api (fixtures, `page.request`), not through the UI, unless the UI is what the test checks. Tests do not depend on each other and run in parallel (`fullyParallel: true`).

## Debugging

- Reporters: `list` and `html` locally, `github` and `html` in CI. The HTML report is written to `apps/e2e/playwright-report/` and never opens on its own; open it with `pnpm --filter @job-tracker/e2e exec playwright show-report`.
- Artifacts in `apps/e2e/test-results/`: a screenshot and a video for each failed test, and a trace on the first retry. Retries are `2` in CI and `0` locally, so for a local trace run with `--trace on`, for example `pnpm --filter @job-tracker/e2e exec playwright test --trace on`. Open a trace with `pnpm --filter @job-tracker/e2e exec playwright show-trace <path-to-trace.zip>`.
- `make e2e-ui` runs the suite in UI mode with a timeline, DOM snapshots and a watch mode.
- Server output: the api and preview `stderr` is shown in the Playwright output; `stdout` is ignored.
- Both report folders are git-ignored. `test.only` fails the run in CI (`forbidOnly`).

### CI

The `web-e2e` job in [`.github/workflows/ci.yml`](../../../.github/workflows/ci.yml) starts the containers of [`docker-compose.e2e.yml`](../../../docker-compose.e2e.yml) (the same stack as `make e2e`, with no env passed to the tests), restores the Playwright browsers from a cache keyed by the Playwright version, installs Chromium and its system dependencies, and runs `pnpm exec turbo run test:e2e --filter=@job-tracker/e2e`. Every run that is not cancelled uploads `playwright-report/` and `test-results/` as the `playwright-report` artifact (kept 7 days). Download it from the run page and open it with `playwright show-report <folder>`.

## Related docs

- [`apps/web/docs/mvp-plan.md`](../../web/docs/mvp-plan.md), phase 14 (the suite), 17.6 and 18.10 (the application specs)
- [`docs/authentication-flow.md`](../../../docs/authentication-flow.md): the refresh cookie and session restore that the auth specs cover
- [`apps/api/docs/testing.md`](../../api/docs/testing.md): the api unit and e2e suites
