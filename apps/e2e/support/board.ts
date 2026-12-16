import type { Locator, Page } from '@playwright/test';

/** The card or the search result of a company: one link whose name starts with the company. */
export function card(scope: Page | Locator, company: string): Locator {
  return scope.getByRole('link', { name: new RegExp(`^${company} `) });
}
