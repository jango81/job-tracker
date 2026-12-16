import { fulfillInternalError } from '../support/problem-details.ts';
import { expect, test } from '../support/fixtures.ts';

const BOARD_PATH = '/api/v1/board';

test.describe('board load', () => {
  test('moves the focus to the heading when Try again loads the board', async ({
    page,
    user,
  }) => {
    // `user` signs the account in: its refresh cookie is in the browser context.
    void user;
    let failing = true;
    // The first answers are 500s: the query retries them before it shows the error.
    await page.route(`**${BOARD_PATH}`, async (route) => {
      if (!failing) {
        await route.continue();
        return;
      }
      await fulfillInternalError(route);
    });

    await page.goto('/');
    const retry = page.getByRole('button', { name: 'Try again' });
    await expect(retry).toBeVisible({ timeout: 20_000 });

    failing = false;
    await retry.click();

    // The button is removed when the board arrives; the focus must land on the heading, in a real browser.
    await expect(page.getByRole('heading', { name: 'Board' })).toBeFocused();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});
