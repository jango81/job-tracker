import { expect, test } from '../../support/fixtures.ts';
import { fillAuthForm } from '../../support/auth-form.ts';
import { accountRegion } from '../../support/app-shell.ts';

test.describe('sign up', () => {
  test('creates an account from the sign-up tab and opens the board', async ({
    page,
    credentials,
  }) => {
    await page.goto('/login');
    await page.getByRole('tab', { name: 'Create account' }).click();
    await expect(
      page.getByRole('heading', { name: 'Create your account' }),
    ).toBeVisible();

    await fillAuthForm(page, credentials);
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page.getByRole('heading', { name: 'Board' })).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    const account = await accountRegion(page);
    await expect(account.getByText(credentials.email)).toBeVisible();
  });
});
