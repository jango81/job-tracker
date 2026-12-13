import { expect, test } from '../../support/fixtures.ts';
import { fillAuthForm } from '../../support/auth-form.ts';

// The api allows 5 login requests per minute per IP. The fixture flushes the rate-limit
// counters before this test, so its five failed attempts start from zero, and the sixth
// request, made by the form, is the one that is refused.
const FAILED_ATTEMPTS = 5;
const WRONG_PASSWORD = 'wrong-password-value';

test.describe('rate limit', () => {
  test('shows the too-many-attempts alert after the login limit is reached', async ({
    page,
    context,
    user,
  }) => {
    for (let attempt = 0; attempt < FAILED_ATTEMPTS; attempt += 1) {
      const response = await page.request.post('/api/v1/auth/login', {
        data: { email: user.email, password: WRONG_PASSWORD },
      });
      expect(response.status()).toBe(401);
    }

    await context.clearCookies();
    await page.goto('/login');
    await fillAuthForm(page, { email: user.email, password: WRONG_PASSWORD });
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(
      page
        .getByRole('alert')
        .getByText('Too many attempts. Wait a minute and try again.', {
          exact: true,
        }),
    ).toBeVisible();
  });
});
