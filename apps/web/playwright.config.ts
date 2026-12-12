import { defineConfig, devices } from '@playwright/test';
import {
  apiEnv,
  E2E_API_PORT,
  E2E_WEB_PORT,
  E2E_WEB_URL,
  inheritedEnv,
} from './e2e/support/e2e-env.ts';

// Rate limits of the api (apps/api throttling), per client IP and per minute:
// register 5, login 5, refresh 10, logout 10. Every e2e request comes from one IP, so
// each route has one shared budget for the whole run.
//
// The fixtures flush the e2e Redis before each test, so a counter only holds the calls
// made since the last flush by the tests that are running now. With W workers, a route
// can therefore collect at most W x (its largest number of calls in one test). Keep:
//
//   W x max-calls-per-test(route) <= limit(route)
//
// Today: W = 2; refresh <= 3 per test (2 x 3 = 6 <= 10); login <= 2 per test
// (2 x 2 = 4 <= 5); register and logout <= 1 per test. The `rate-limit` project runs
// last, after the other projects, and flushes before its own test.
// Changing W or adding a test with more calls means re-checking this table and
// apps/web/docs/e2e.md.
const WORKERS = 2;

/** Base URL of the api started for the run; the web preview proxies `/api` to it. */
const API_URL = `http://localhost:${E2E_API_PORT}`;

export default defineConfig({
  testDir: './e2e',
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
      // Uses the desktop settings; it runs after the other projects so that it has
      // the rate-limit window to itself.
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 960 },
      },
      testMatch: /rate-limit\.spec\.ts/,
      dependencies: ['desktop', 'mobile'],
    },
  ],
  webServer: [
    {
      // Creates the e2e database, applies the migrations, then starts the built api.
      // Playwright starts webServers before globalSetup, so the database exists before
      // any test runs.
      command:
        'node ../web/e2e/support/create-database.ts && pnpm exec typeorm migration:run -d dist/database/data-source.js && node dist/main.js',
      cwd: '../api',
      env: apiEnv(),
      url: `${API_URL}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      // `vite preview` serves the production build with the same /api proxy as the dev
      // server. The proxy target is read from API_PROXY_TARGET in vite.config.ts.
      command: `pnpm exec vite preview --port ${E2E_WEB_PORT} --strictPort`,
      env: {
        ...inheritedEnv(),
        API_PROXY_TARGET: API_URL,
      },
      url: E2E_WEB_URL,
      reuseExistingServer: false,
      stdout: 'ignore',
      stderr: 'pipe',
    },
  ],
});
