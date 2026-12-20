import { vi } from 'vitest';

/**
 * jsdom has no layout, so the drag and drop of the desktop board needs rects from somewhere. This
 * stubs `getBoundingClientRect` from the DOM, using the same geometry for every test: stage n starts
 * at x = 300 n and is 520 px tall; its cards are stacked 60 px apart
 * from y = 40, each 50 px tall. The Stages region covers every stage, from its left edge (x = 0 by
 * default; pass `regionLeft` to clip the stages on the left). The card list of a stage fills it from the
 * first card down. The drag copy in the overlay gets the
 * rect of the card it copies. Transforms are ignored on purpose: dnd kit measures the droppables
 * without them too.
 *
 * Installed with `vi.spyOn`, so the stub is restored after each test (`restoreMocks` in the config).
 */

const STAGE_SPACING = 300;
const STAGE_WIDTH = 240;
const STAGE_HEIGHT = 520;
const CARD_TOP = 40;
const CARD_SPACING = 60;
const CARD_HEIGHT = 50;
const REGION_SELECTOR = '[role="region"][aria-label="Stages"]';

export interface BoardLayoutOptions {
  /** The left edge of the Stages region. Stages left of it are clipped, as the region clips them. */
  regionLeft?: number;
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const EMPTY: Box = { left: 0, top: 0, width: 0, height: 0 };

function stagesOf(region: Element): HTMLElement[] {
  return Array.from(region.children).filter(
    (child): child is HTMLElement => child.tagName === 'SECTION',
  );
}

function stageBox(index: number): Box {
  return {
    left: index * STAGE_SPACING,
    top: 0,
    width: STAGE_WIDTH,
    height: STAGE_HEIGHT,
  };
}

/** The region spans from its left edge to the right edge of its last stage. */
function regionBox(region: Element, left: number): Box {
  const count = stagesOf(region).length;
  const right = count === 0 ? left : (count - 1) * STAGE_SPACING + STAGE_WIDTH;
  return { left, top: 0, width: right - left, height: STAGE_HEIGHT };
}

function cardBox(stageIndex: number, cardIndex: number): Box {
  return {
    left: stageIndex * STAGE_SPACING,
    top: CARD_TOP + cardIndex * CARD_SPACING,
    width: STAGE_WIDTH,
    height: CARD_HEIGHT,
  };
}

/** The box of one element of the desktop board: the region, a stage section, a card or a drag copy. */
function boxOf(element: Element, regionLeft: number): Box {
  const region = element.closest(REGION_SELECTOR);
  if (region !== null) {
    if (element === region) return regionBox(region, regionLeft);

    const stage = element.closest('section');
    if (stage === null) return EMPTY;
    const stageIndex = stagesOf(region).indexOf(stage);
    if (stageIndex === -1) return EMPTY;
    if (element === stage) return stageBox(stageIndex);

    if (element.tagName === 'UL') {
      return {
        ...stageBox(stageIndex),
        top: CARD_TOP,
        height: STAGE_HEIGHT - CARD_TOP,
      };
    }

    const item = element.closest('li');
    if (item === null || item.parentElement === null) return EMPTY;
    return cardBox(
      stageIndex,
      Array.from(item.parentElement.children).indexOf(item),
    );
  }

  // The drag copy sits outside the region. It is measured as the card it copies.
  const copy = element.closest('[inert]');
  if (copy === null) return EMPTY;
  const source = Array.from(
    document.querySelectorAll(`${REGION_SELECTOR} li`),
  ).find((item) => item.textContent === copy.textContent);
  return source ? boxOf(source, regionLeft) : EMPTY;
}

export function stubBoardLayout({
  regionLeft = 0,
}: BoardLayoutOptions = {}): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      const box = boxOf(this, regionLeft);
      return {
        ...box,
        x: box.left,
        y: box.top,
        right: box.left + box.width,
        bottom: box.top + box.height,
        toJSON: () => ({}),
      } as DOMRect;
    },
  );
}
