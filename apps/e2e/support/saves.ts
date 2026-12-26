import { expect, type Page } from '@playwright/test';

/** How long a save may take to be sent and answered before the test fails. */
const SAVE_TIMEOUT_MS = 10_000;

/** The api request that a step sends: its method and the path it targets. */
export interface SaveTarget {
  method: 'POST' | 'PATCH' | 'DELETE';
  path: RegExp;
  /** Names the save in the failure message, such as "saving the card move". */
  what: string;
}

/**
 * Runs `action` (the step that sends the save) and waits for the request it sends: the first response
 * of the page with the target's method and path, which must be a success. The wait is registered before
 * the action runs, so the answer cannot be missed, and both are awaited together: when the action fails,
 * that error is the one reported, and a step that sends nothing fails after `SAVE_TIMEOUT_MS`.
 */
export async function saveRequest(
  page: Page,
  target: SaveTarget,
  action: () => Promise<void>,
): Promise<void> {
  const saved = page
    .waitForResponse(
      (candidate) =>
        candidate.request().method() === target.method &&
        target.path.test(candidate.url()),
      { timeout: SAVE_TIMEOUT_MS },
    )
    .then((response) => {
      expect(response.status(), target.what).toBeLessThan(300);
    });
  await Promise.all([saved, action()]);
}
