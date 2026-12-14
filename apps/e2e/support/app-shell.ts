import type { Locator, Page } from '@playwright/test';

/**
 * The width from which the app shows the desktop sidebar (`shared/lib/viewport`, `DESKTOP_QUERY`).
 * Below it the account and the sign-out are in the mobile menu, not on the page.
 */
const DESKTOP_MIN_WIDTH = 768;

/**
 * Whether the page uses the mobile layout. It is decided by the viewport width, not by whether an
 * element is visible: the menu button and the menu exist in the DOM on desktop too.
 */
export function usesMobileMenu(page: Page): boolean {
  const viewport = page.viewportSize();
  if (viewport === null) {
    throw new Error('The page has no viewport size, so its layout is unknown.');
  }
  return viewport.width < DESKTOP_MIN_WIDTH;
}

/** Opens the mobile menu when the layout has one; on desktop the sidebar is already on screen. */
export async function openAppMenu(page: Page): Promise<void> {
  if (usesMobileMenu(page)) {
    await page.getByRole('button', { name: 'Open menu' }).click();
  }
}

/**
 * The region that holds the account (the email and Sign out) for this layout: the menu dialog on
 * mobile, which is opened first, and the sidebar on desktop. Locators inside it match one element,
 * because the other layout's copy is not in the accessibility tree.
 */
export async function accountRegion(page: Page): Promise<Locator> {
  if (usesMobileMenu(page)) {
    await openAppMenu(page);
    return page.getByRole('dialog', { name: 'Menu' });
  }
  return page.getByRole('complementary');
}
