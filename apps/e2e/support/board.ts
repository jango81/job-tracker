import { expect, type Locator, type Page } from '@playwright/test';

/** The card or the search result of a company: one link whose name starts with the company. */
export function card(scope: Page | Locator, company: string): Locator {
  return scope.getByRole('link', { name: new RegExp(`^${company} `) });
}

/** The cards of one stage column of the desktop board or of a mobile stage panel, in order. */
export function cardsIn(scope: Locator): Locator {
  return scope.getByRole('listitem').getByRole('link');
}

/** One stage column of the desktop board, by its name (the stage label). */
export function stageColumn(page: Page, stage: string): Locator {
  return page.getByRole('region', { name: stage, exact: true });
}

/** A point on the page, in CSS pixels of the viewport. */
interface Spot {
  x: number;
  y: number;
}

/**
 * A point in the middle of `locator` horizontally, and `yFraction` of the way down it (0 is the top
 * edge, 1 the bottom edge). The locator must be visible: a missing box fails the test.
 */
export async function pointIn(
  locator: Locator,
  yFraction: number,
): Promise<Spot> {
  const box = await locator.boundingBox();
  if (box === null) {
    throw new Error(
      'The element has no box on the page, so it cannot be dragged to.',
    );
  }
  return { x: box.x + box.width / 2, y: box.y + box.height * yFraction };
}

/** The api request that saves a card move, by its path. Also usable with `page.route`. */
export const MOVE_REQUEST = /\/api\/v1\/applications\/[^/]+\/move$/;

/** How long a move may take to be sent and answered before the test fails. */
const SAVE_TIMEOUT_MS = 10_000;

/**
 * Runs `action` (the step that sends a card move) and waits for the save it sends: the first
 * `PATCH .../move` response of the page, which must be a success. The wait is registered before the
 * action runs, so the answer cannot be missed, and both are awaited together: when the action fails,
 * that error is the one reported, and a drop that sends nothing fails after `SAVE_TIMEOUT_MS`.
 */
export async function saveMove(
  page: Page,
  action: () => Promise<void>,
): Promise<void> {
  const saved = page
    .waitForResponse(
      (candidate) =>
        candidate.request().method() === 'PATCH' &&
        MOVE_REQUEST.test(candidate.url()),
      { timeout: SAVE_TIMEOUT_MS },
    )
    .then((response) => {
      expect(response.status(), 'saving the card move').toBeLessThan(300);
    });
  await Promise.all([saved, action()]);
}

/**
 * Drags a card with the mouse and drops it at `drop`. The mouse moves in steps: the first 5 px start
 * the drag (the MouseSensor activation distance). Before the release it waits for the dnd kit
 * announcement that names the slot under the pointer, so the release happens on the slot the test
 * chose. The announcement is a live region; the text is `announced`, the full sentence.
 */
export async function dragCardWithMouse(
  page: Page,
  source: Locator,
  drop: Spot,
  announced: string,
): Promise<void> {
  const from = await pointIn(source, 0.5);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 10, { steps: 4 });
  await page.mouse.move(drop.x, drop.y, { steps: 20 });
  await expect(page.getByRole('status').filter({ hasText: announced }), {
    message: 'the pointer is over the expected slot',
  }).toHaveCount(1);
  await page.mouse.up();
}
