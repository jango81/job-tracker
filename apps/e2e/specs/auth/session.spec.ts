import { accountRegion } from '../../support/app-shell.ts';
import { expect, test } from '../../support/fixtures.ts';

test.describe('session', () => {
  test('keeps the signed-in user after a reload', async ({ page, user }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Board' })).toBeVisible();

    await page.reload();

    await expect(page.getByRole('heading', { name: 'Board' })).toBeVisible();
    const account = await accountRegion(page);
    await expect(account.getByText(user.email)).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });

  test('sends a visitor without a session from a protected page to /login', async ({
    page,
  }) => {
    await page.goto('/contacts');

    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole('heading', { name: 'Welcome back' }),
    ).toBeVisible();
  });

  test('signs out, returns to /login and stays signed out after a reload', async ({
    page,
    user,
  }) => {
    await page.goto('/');
    const account = await accountRegion(page);
    await expect(account.getByText(user.email)).toBeVisible();

    await account.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole('heading', { name: 'Welcome back' }),
    ).toBeVisible();

    await page.reload();

    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole('heading', { name: 'Welcome back' }),
    ).toBeVisible();
  });
});
