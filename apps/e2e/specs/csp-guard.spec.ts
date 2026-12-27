import { expect, test } from '../support/fixtures.ts';

// Proves that the CSP collector of the shared fixtures works: this test makes the page run an
// inline script, which the production CSP blocks, then checks that the collector saw the
// violation. Every other test fails when a violation is reported, so the collector must not
// stay silent.

test('the collector reports a script that the CSP blocks', async ({
  page,
  cspViolations,
}) => {
  await page.goto('/login');

  // A script element created by the page runs under the page's CSP, which has no
  // 'unsafe-inline' and no hash for it. The browser blocks it and reports the violation.
  await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'window.cspProbe = true;';
    document.head.append(script);
  });

  await expect.poll(() => cspViolations.length).toBeGreaterThan(0);
  expect(cspViolations[0]).toContain('script-src');

  // The violation is the one this test causes on purpose: clear it so the guard passes.
  cspViolations.length = 0;
});
