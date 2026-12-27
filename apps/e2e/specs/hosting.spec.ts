import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '../support/fixtures.ts';

// The response headers of `vite preview` come from apps/web/vercel.json, the file Vercel reads
// too: vite-hosting-headers.ts runs the same `routes` in the same order. These specs check the
// production headers in a real browser. Preview emulates Vercel here, so these checks cover the
// preview server's answers, not the Vercel platform itself; apps/e2e/docs/e2e.md lists what only
// a deployment can show.

interface VercelRoute {
  src?: string;
  status?: number;
  headers?: Record<string, string>;
}

const vercelConfig: { routes: VercelRoute[] } = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../web/vercel.json'), 'utf8'),
);

/** The response headers of the route with this `src`. Throws when the route or its headers are missing. */
function headersOf(src: string): Record<string, string> {
  const route = vercelConfig.routes.find((candidate) => candidate.src === src);
  if (route?.headers === undefined) {
    throw new Error(`vercel.json has no headers route with src "${src}"`);
  }
  return route.headers;
}

/** One header value of a route. Throws when the header is missing, so it can never be undefined. */
function headerOf(src: string, key: string): string {
  const value = headersOf(src)[key];
  if (value === undefined) {
    throw new Error(`vercel.json route "${src}" has no ${key} header`);
  }
  return value;
}

const PAGE_HEADERS = headersOf('^/(.*)$');
const IMMUTABLE_CACHE = headerOf('^/assets/(.*)$', 'Cache-Control');

test.describe('hosting headers', () => {
  test('the document carries the security headers and the CSP of vercel.json', async ({
    page,
  }) => {
    const response = await page.goto('/login');
    const headers = response?.headers() ?? {};

    expect(response?.status()).toBe(200);
    for (const [key, value] of Object.entries(PAGE_HEADERS)) {
      expect(headers[key.toLowerCase()], key).toBe(value);
    }
  });

  test('opens a protected page directly and falls back to the app', async ({
    page,
    user,
  }) => {
    // `user` signs the account in: its refresh cookie is in the browser context.
    void user;

    const response = await page.goto('/contacts');

    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole('heading', { name: 'Contacts', exact: true }),
    ).toBeVisible();
  });

  test('answers a missing asset with 404, the security headers and no year-long cache', async ({
    page,
  }) => {
    // Preview emulates Vercel here: the security headers run before the filesystem step, and
    // the cache rule only after a file was found. So a missing asset is never cached as immutable,
    // even when a browser keeps a 404 after a rollback.
    const response = await page.request.get('/assets/missing-e2e-asset.js');
    const headers = response.headers();

    expect(response.status()).toBe(404);
    expect(headers['content-type'] ?? '').not.toContain('text/html');
    expect(headers['cache-control'] ?? '').not.toContain('immutable');
    expect(headers['content-security-policy']).toBe(
      PAGE_HEADERS['Content-Security-Policy'],
    );
  });

  test('caches the hashed assets for a year as immutable', async ({ page }) => {
    await page.goto('/login');
    const src = await page.locator('script[type="module"]').getAttribute('src');
    if (!src) throw new Error('the built document has no module script');

    const response = await page.request.get(src);

    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toBe(IMMUTABLE_CACHE);
  });

  test('answers the health route with 404 and keeps the liveness route on the api', async ({
    page,
  }) => {
    // The preview server runs the health route of vercel.json, so the readiness route is not
    // public. The liveness route goes through the proxy to the api.
    const readiness = await page.request.get('/api/v1/health');
    const liveness = await page.request.get('/api/v1/health/live');

    expect(readiness.status()).toBe(404);
    expect(liveness.status()).toBe(200);
  });

  test('does not add the page policies to the proxied api responses', async ({
    page,
  }) => {
    // The api sends its own security headers (Helmet), which the proxy passes through. What
    // must not happen is the page's policy and referrer policy being added to them.
    const response = await page.request.get('/api/v1/health/live');
    const headers = response.headers();

    expect(response.status()).toBe(200);
    expect(headers['content-security-policy']).not.toBe(
      PAGE_HEADERS['Content-Security-Policy'],
    );
    expect(headers['referrer-policy']).not.toBe(
      PAGE_HEADERS['Referrer-Policy'],
    );
  });
});
