import { randomUUID } from 'node:crypto';
import { expect as baseExpect, test as base } from '@playwright/test';
import { Redis } from 'ioredis';
import { E2E_REDIS, E2E_REDIS_DB } from './e2e-env.ts';

// Specs import `test` and `expect` from this file only. Each test gets its own user and
// its own data; nothing is shared between tests except the e2e infrastructure.

/** Login data of a test user. The password is the same for every user of the suite. */
interface Credentials {
  email: string;
  password: string;
}

/** A registered user. The access token authorizes api calls made by the test itself. */
export interface RegisteredUser extends Credentials {
  accessToken: string;
}

/** Password of every e2e user. It is above the api minimum (8 characters). */
const E2E_PASSWORD = 'e2e-correct-horse-battery';

/** Path of the refresh token cookie; the api sets it on register, login and refresh. */
const REFRESH_COOKIE_NAME = 'refresh_token';
const REFRESH_COOKIE_PATH = '/api/v1/auth';

type WorkerFixtures = {
  /** Connection to the e2e Redis database. Shared by the tests of one worker. */
  redis: Redis;
};

type TestFixtures = {
  /**
   * Content Security Policy violations reported by the pages of the test. Filled by the
   * collector below; a test that causes one on purpose must clear it before it ends.
   */
  cspViolations: string[];
  /** Clears the throttler counters before the test, so the rate limits start fresh. */
  resetRateLimits: void;
  /** Fresh credentials for one test; the account is not created yet. */
  credentials: Credentials;
  /** A user registered through the api, whose refresh cookie is in the test's browser context. */
  user: RegisteredUser;
};

export const test = base.extend<TestFixtures, WorkerFixtures>({
  redis: [
    async ({}, use) => {
      // Compares with the literal 2, not only with the constant, so changing E2E_REDIS_DB
      // alone cannot move the flush to another index. Database 0 holds development data;
      // database 1 belongs to the api e2e suite.
      const db: number = E2E_REDIS_DB;
      if (db !== 2) {
        throw new Error(
          `The e2e suite flushes Redis database 2 only, but E2E_REDIS_DB is ${db}. ` +
            'Database 0 is development data and database 1 is the api e2e suite.',
        );
      }
      const client = new Redis({
        host: E2E_REDIS.host,
        port: E2E_REDIS.port,
        password: E2E_REDIS.password,
        db,
      });
      try {
        await use(client);
      } finally {
        await client.quit();
      }
    },
    { scope: 'worker' },
  ],

  // Collects the `securitypolicyviolation` events of every page of the test, so a blocked
  // script or font fails the test that caused it. The pages run the production CSP of
  // apps/web/vercel.json (vite preview applies it too). Auto: every test gets it.
  cspViolations: [
    async ({ context }, use) => {
      const violations: string[] = [];
      await context.exposeBinding(
        'reportCspViolation',
        (_source, report: string) => {
          violations.push(report);
        },
      );
      await context.addInitScript(() => {
        window.addEventListener('securitypolicyviolation', (event) => {
          const blocked = event.blockedURI || 'inline code';
          const from = `${event.sourceFile}:${event.lineNumber}`;
          const report = `${event.violatedDirective} blocked ${blocked} from ${from} sample "${event.sample}"`;
          void (
            window as unknown as {
              reportCspViolation: (report: string) => Promise<void>;
            }
          ).reportCspViolation(report);
        });
      });
      await use(violations);
      baseExpect(
        violations,
        'the page reported Content Security Policy violations',
      ).toEqual([]);
    },
    { auto: true },
  ],

  resetRateLimits: [
    async ({ redis }, use) => {
      await redis.flushdb();
      await use();
    },
    { auto: true },
  ],

  credentials: async ({}, use) => {
    await use({
      email: `e2e-${randomUUID()}@example.test`,
      password: E2E_PASSWORD,
    });
  },

  user: async ({ page, credentials }, use) => {
    const response = await page.request.post('/api/v1/auth/register', {
      data: credentials,
    });
    baseExpect(response.status(), 'registering the e2e user').toBe(201);

    const cookies = await page.context().cookies();
    const refresh = cookies.find(
      (cookie) =>
        cookie.name === REFRESH_COOKIE_NAME &&
        cookie.path === REFRESH_COOKIE_PATH,
    );
    baseExpect(
      refresh,
      'register must set the refresh token cookie for the browser context',
    ).toBeDefined();

    const { accessToken } = (await response.json()) as { accessToken: string };
    baseExpect(
      accessToken,
      'register must return an access token',
    ).toBeTruthy();
    await use({ ...credentials, accessToken });
  },
});

export const expect = baseExpect;
