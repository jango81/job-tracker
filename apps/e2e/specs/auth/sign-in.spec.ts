import { expect, test } from '../../support/fixtures.ts';
import { fillAuthForm } from '../../support/auth-form.ts';

const WRONG_PASSWORD = 'wrong-password-value';

test.describe('sign in', () => {
  test('signs in with an existing account and opens the board', async ({
    page,
    context,
    user,
  }) => {
    // The fixture registers the user through the page's own cookie jar. Clearing it makes
    // this page start signed out, as a visitor with a new browser would.
    await context.clearCookies();
    await page.goto('/login');

    await fillAuthForm(page, user);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page.getByRole('heading', { name: 'Board' })).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });

  test('shows the wrong-password alert and keeps the entered email', async ({
    page,
    context,
    user,
  }) => {
    await context.clearCookies();
    await page.goto('/login');

    await fillAuthForm(page, { email: user.email, password: WRONG_PASSWORD });
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(
      page
        .getByRole('alert')
        .getByText('Email or password is incorrect.', { exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel('Email')).toHaveValue(user.email);
    await expect(page).toHaveURL(/\/login$/);
  });
});
