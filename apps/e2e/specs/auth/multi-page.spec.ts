import { accountRegion } from '../../support/app-shell.ts';
import { expect, test } from '../../support/fixtures.ts';

/** Refresh calls one test may make across all its pages (see playwright.config.ts). */
const MAX_REFRESH_CALLS = 3;
const REFRESH_PATH = '/api/v1/auth/refresh';

test.describe('multiple pages of one browser context', () => {
  test('signing out in one page sends the other page to /login', async ({
    context,
    page,
    user,
  }) => {
    let refreshCalls = 0;
    context.on('request', (request) => {
      if (new URL(request.url()).pathname === REFRESH_PATH) {
        refreshCalls += 1;
      }
    });

    await page.goto('/');
    const account = await accountRegion(page);
    await expect(account.getByText(user.email)).toBeVisible();
    const other = await context.newPage();
    await other.goto('/');
    const otherAccount = await accountRegion(other);
    await expect(otherAccount.getByText(user.email)).toBeVisible();

    await account.getByRole('button', { name: 'Sign out' }).click();

    await expect(page).toHaveURL(/\/login$/);
    await expect(other).toHaveURL(/\/login$/);
    await expect(
      other.getByRole('heading', { name: 'Welcome back' }),
    ).toBeVisible();
    expect(refreshCalls).toBeLessThanOrEqual(MAX_REFRESH_CALLS);
  });
});
