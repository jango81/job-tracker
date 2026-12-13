import { defineConfig, devices } from '@playwright/test';
import {
  E2E_API_URL,
  E2E_WEB_PORT,
  E2E_WEB_URL,
} from './e2e/support/e2e-env.ts';

// Rate limits of the api (apps/api/src/throttling/throttling.constants.ts), per client IP
// and per minute: register 5, login 5, refresh 10, logout 10. Every e2e request comes from
// one IP, so each route has one shared budget for the whole run.
//
// The fixtures flush the e2e Redis before each test, so a counter only holds the calls
// made since the last flush by the tests that are running at the same time. With W
// workers, a route can therefore collect at most W x (its largest number of calls in one
// test). Keep:
//
//   W x max-calls-per-test(route) <= limit(route)
//
// Measured per test (desktop and mobile): refresh at most 2 (multi-page.spec.ts asserts
// the ceiling of 3), login 1, register 1, logout 1. With W = 2: refresh 2 x 3 = 6 <= 10,
// login 2 x 1 = 2 <= 5, register 2 x 1 <= 5, logout 2 x 1 <= 10.
//
// The `rate-limit` project is the exception: its single test sends 6 login requests on
// purpose (5 failed ones, then the refused form submit). It runs with `workers: 1`, so
// no other copy of it shares the counter, and it runs after `desktop` and `mobile`
// (`dependencies`), so their calls are not counted either. It flushes before its own
// test, as every test does.
//
// Changing W or adding a test with more calls means re-checking this table and
// apps/web/docs/e2e.md.
const WORKERS = 2;

export default defineConfig({
  testDir: './e2e',
  // Specs only: e2e/support holds Vitest unit tests (*.test.ts) of the e2e helpers.
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  workers: WORKERS,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI
    ? [['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: E2E_WEB_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 960 },
      },
      testIgnore: /rate-limit\.spec\.ts/,
    },
    {
      name: 'mobile',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
      },
      testIgnore: /rate-limit\.spec\.ts/,
    },
    {
      name: 'rate-limit',
      // One worker: with `--repeat-each`, two copies of this test would share the login
      // counter and the second one would hit the limit early. Uses the desktop settings;
      // it runs after the other projects so that it has the rate-limit window to itself.
      workers: 1,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 960 },
      },
      testMatch: /rate-limit\.spec\.ts/,
      dependencies: ['desktop', 'mobile'],
    },
  ],
  // Both servers start through run-with-env.ts, which gives them exactly the environment
  // from e2e-env.ts (apiEnv / webEnv) instead of the shell's. Keep `"`, `$` and `%` out
  // of the inner commands: they are quoted the same way in sh and cmd.exe only without.
  webServer: [
    {
      // Creates the e2e database, applies the migrations, then starts the built api.
      // Playwright starts webServers before globalSetup, so the database exists before
      // any test runs.
      command:
        'node ../web/e2e/support/run-with-env.ts api "node ../web/e2e/support/create-database.ts && pnpm exec typeorm migration:run -d dist/database/data-source.js && node dist/main.js"',
      cwd: '../api',
      url: `${E2E_API_URL}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      // `vite preview` serves the production build with the same /api proxy as the dev
      // server. The proxy target is read from API_PROXY_TARGET in vite.config.ts.
      command: `node e2e/support/run-with-env.ts web "pnpm exec vite preview --port ${E2E_WEB_PORT} --strictPort"`,
      url: E2E_WEB_URL,
      reuseExistingServer: false,
      stdout: 'ignore',
      stderr: 'pipe',
    },
  ],
});
