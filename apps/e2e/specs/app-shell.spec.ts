import { openAppMenu, usesMobileMenu } from '../support/app-shell.ts';
import { expect, test } from '../support/fixtures.ts';

// Every test loads the board once in `beforeEach` (one refresh call), within the budget of
// playwright.config.ts.

test.describe('app shell', () => {
  test.beforeEach(async ({ page, user }) => {
    // `user` signs the account in: its refresh cookie is in the browser context.
    void user;
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Board' })).toBeVisible();
  });

  test('navigates to Contacts through the main navigation', async ({
    page,
  }) => {
    await openAppMenu(page);
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Contacts' })
      .click();

    await expect(page).toHaveURL(/\/contacts$/);
    await expect(
      page.getByRole('heading', { name: 'Contacts', exact: true }),
    ).toBeVisible();
  });

  test('never scrolls the page sideways, even when the columns do not fit', async ({
    page,
  }) => {
    // Desktop shows every stage as a column region; mobile shows one stage at a time, as tabs.
    if (usesMobileMenu(page)) {
      await expect(
        page.getByRole('tab', { name: /^Rejected / }),
      ).toBeAttached();
    } else {
      await expect(
        page.getByRole('region', { name: 'Rejected' }),
      ).toBeAttached();
    }

    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );

    expect(overflow).toBe(0);
  });

  test.describe('mobile layout', () => {
    test.skip(
      ({ isMobile }) => !isMobile,
      'The mobile menu exists only on the mobile layout.',
    );

    test('closes the menu after a navigation and moves focus to the page', async ({
      page,
    }) => {
      await openAppMenu(page);
      const menu = page.getByRole('dialog', { name: 'Menu' });
      await expect(menu).toBeVisible();

      await menu
        .getByRole('navigation', { name: 'Main' })
        .getByRole('link', { name: 'Contacts' })
        .click();

      await expect(page).toHaveURL(/\/contacts$/);
      await expect(menu).toBeHidden();
      await expect(page.getByRole('main')).toBeFocused();
    });

    test('closes the menu with a swipe to the right', async ({ page }) => {
      await openAppMenu(page);
      const menu = page.getByRole('dialog', { name: 'Menu' });
      // The menu slides in: wait until it rests on the right edge, or the press misses it.
      await expect(menu).toBeInViewport({ ratio: 1 });
      const box = await menu.boundingBox();
      if (box === null) {
        throw new Error('The menu has no box while it is open.');
      }
      // A mouse drag produces the same pointer events as a touch swipe for the menu.
      const y = box.y + box.height / 2;
      await page.mouse.move(box.x + 40, y);
      await page.mouse.down();
      await page.mouse.move(box.x + 240, y, { steps: 10 });
      await page.mouse.up();

      await expect(menu).toBeHidden();
    });

    test('closes the menu with a press on the scrim', async ({ page }) => {
      await openAppMenu(page);
      const menu = page.getByRole('dialog', { name: 'Menu' });
      await expect(menu).toBeVisible();

      // The left part of the viewport is the scrim, outside the panel.
      await page.mouse.click(20, 400);

      await expect(menu).toBeHidden();
    });
  });

  test.describe('desktop layout', () => {
    test.skip(
      ({ isMobile }) => isMobile,
      'The sidebar is the navigation of the desktop layout only.',
    );

    test('hides the menu button and shows the sidebar', async ({ page }) => {
      await expect(
        page.getByRole('button', { name: 'Open menu' }),
      ).toBeHidden();
      await expect(
        page.getByRole('navigation', { name: 'Main' }),
      ).toBeVisible();
    });
  });
});
