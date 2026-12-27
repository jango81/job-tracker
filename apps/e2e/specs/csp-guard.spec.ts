import { expect, settleCspReports, test } from '../support/fixtures.ts';

// Proves that the CSP collector of the shared fixtures records a violation that is caused by the
// last action of a test. The test is a normal test that passes when the collector works: it
// causes exactly one violation, lets the pages deliver their pending reports, checks the single
// report once, and clears it on purpose so the teardown check of the fixture passes. If the
// collector stops recording, or the reports are not delivered in time, the assertion fails.

test('the collector records exactly one blocked-script violation caused by the last action', async ({
  page,
  context,
  cspViolations,
}) => {
  await page.goto('/login');
  await expect(
    page.getByRole('heading', { name: 'Welcome back' }),
  ).toBeVisible();

  // A script element created by the page runs under the page's CSP, which has no
  // 'unsafe-inline' and no hash for it. The browser blocks it and reports the violation.
  await page.evaluate(() => {
    // Scheduled on a timer: the violation happens after this action has returned.
    setTimeout(() => {
      const script = document.createElement('script');
      script.textContent = 'window.cspProbe = true;';
      document.head.append(script);
    }, 0);
  });

  await settleCspReports(context);
  expect(cspViolations).toEqual([expect.stringContaining('script-src')]);

  // The violation is the one this test causes on purpose: clear it so the teardown check passes.
  cspViolations.length = 0;
});
