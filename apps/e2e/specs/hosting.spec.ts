import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '../support/fixtures.ts';

// The response headers of `vite preview` come from apps/web/vercel.json, the file Vercel reads
// too. These specs check the production headers in a real browser: the CSP of the document,
// the SPA fallback, the 404 of a missing asset and the cache rule of the hashed assets.

interface HeaderRule {
  source: string;
  headers: { key: string; value: string }[];
}

const vercelConfig: { headers: HeaderRule[] } = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../web/vercel.json'), 'utf8'),
);

function headersOf(source: string): { key: string; value: string }[] {
  return (
    vercelConfig.headers.find((rule) => rule.source === source)?.headers ?? []
  );
}

const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';

test.describe('hosting headers', () => {
  test('the document carries the security headers and the CSP of vercel.json', async ({
    page,
  }) => {
    const response = await page.goto('/login');
    const headers = response?.headers() ?? {};

    expect(response?.status()).toBe(200);
    for (const { key, value } of headersOf('/(.*)')) {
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

  test('answers a missing asset with 404, not with the app page', async ({
    page,
  }) => {
    const response = await page.request.get('/assets/missing-e2e-asset.js');

    expect(response.status()).toBe(404);
    expect(response.headers()['content-type'] ?? '').not.toContain('text/html');
  });

  test('caches the hashed assets for a year as immutable', async ({ page }) => {
    await page.goto('/login');
    const src = await page.locator('script[type="module"]').getAttribute('src');
    if (!src) throw new Error('the built document has no module script');

    const response = await page.request.get(src);

    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toBe(IMMUTABLE_CACHE);
  });

  test('does not add the page policies to the proxied api responses', async ({
    page,
  }) => {
    // The api sends its own security headers (Helmet), which the proxy passes through. What
    // must not happen is the page's policy and referrer policy being added to them.
    const response = await page.request.get('/api/v1/health/live');
    const headers = response.headers();
    const pageCsp = headersOf('/(.*)').find(
      ({ key }) => key === 'Content-Security-Policy',
    )?.value;
    const pageReferrer = headersOf('/(.*)').find(
      ({ key }) => key === 'Referrer-Policy',
    )?.value;

    expect(response.status()).toBe(200);
    expect(headers['content-security-policy']).not.toBe(pageCsp);
    expect(headers['referrer-policy']).not.toBe(pageReferrer);
  });
});
