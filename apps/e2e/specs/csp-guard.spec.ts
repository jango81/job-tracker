import { expect, test } from '../support/fixtures.ts';

// Proves that the CSP collector of the shared fixtures catches a violation caused by the last
// action of a test. The test is marked `test.fail`: its body passes, and the violation is caused
// as the very last action, so the only way this test fails is the collector's check at teardown.
// If the collector stopped working, the body would pass and Playwright would report the test as
// an unexpected pass, which fails the run. The body checks the login page first, so a page that
// did not load cannot hide behind the expected failure.

test.fail(
  'the collector fails a test whose last action is a script that the CSP blocks',
  async ({ page }) => {
    await page.goto('/login');
    await expect(
      page.getByRole('heading', { name: 'Welcome back' }),
    ).toBeVisible();

    // A script element created by the page runs under the page's CSP, which has no
    // 'unsafe-inline' and no hash for it. The browser blocks it and reports the violation.
    await page.evaluate(() => {
      const script = document.createElement('script');
      script.textContent = 'window.cspProbe = true;';
      document.head.append(script);
    });
  },
);
