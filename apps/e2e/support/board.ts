import { expect, type Locator, type Page } from '@playwright/test';
import { usesMobileMenu } from './app-shell.ts';
import { saveRequest } from './saves.ts';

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

/**
 * Runs `action` (the step that sends a card move) and waits for the save it sends, a `PATCH .../move`
 * that must succeed. See `saveRequest`.
 */
export async function saveMove(
  page: Page,
  action: () => Promise<void>,
): Promise<void> {
  await saveRequest(
    page,
    { method: 'PATCH', path: MOVE_REQUEST, what: 'saving the card move' },
    action,
  );
}

/**
 * The column of a stage on desktop; on mobile, the stage tab is opened and its panel returned. The
 * stage tab is named by the stage and its count, as "Interview 2 applications".
 */
export async function stageOnBoard(
  page: Page,
  stage: string,
): Promise<Locator> {
  if (usesMobileMenu(page)) {
    await page.getByRole('tab', { name: new RegExp(`^${stage} `) }).click();
    return page.getByRole('tabpanel');
  }
  return stageColumn(page, stage);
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

/** How many touch moves a swipe is made of, and how far apart they are in time (see `swipe`). */
const SWIPE_STEPS = 8;
const SWIPE_STEP_MS = 40;

/**
 * Moves a finger from `from` to `to` with real touch events, sent through the Chrome DevTools
 * protocol, so the browser turns them into the pointer events the app reads. The finger moves in
 * `SWIPE_STEPS` steps, `SWIPE_STEP_MS` apart: a fast flick makes Chromium swallow the next tap (fling
 * suppression, with or without the app's code), while these steps do not. The pause only paces the
 * gesture; it waits for no page state. The session is detached at the end.
 */
export async function swipe(page: Page, from: Spot, to: Spot): Promise<void> {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: from.x, y: from.y }],
    });
    for (let step = 1; step <= SWIPE_STEPS; step += 1) {
      await new Promise((resolve) => setTimeout(resolve, SWIPE_STEP_MS));
      const fraction = step / SWIPE_STEPS;
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [
          {
            x: from.x + (to.x - from.x) * fraction,
            y: from.y + (to.y - from.y) * fraction,
          },
        ],
      });
    }
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
  } finally {
    await session.detach();
  }
}
