/** Space kept between the edge of the tab row and a tab that is brought into view. */
const EDGE = 16;

/**
 * The `scrollLeft` that brings a tab fully into view in a horizontally scrolling row, moving as
 * little as possible. Only the horizontal offset is returned, so the page never scrolls sideways
 * or vertically because of it.
 */
export function horizontalScrollTo(
  view: { scrollLeft: number; clientWidth: number },
  tab: { offsetLeft: number; offsetWidth: number },
): number {
  const left = tab.offsetLeft - EDGE;
  const right = tab.offsetLeft + tab.offsetWidth + EDGE;
  if (left < view.scrollLeft) return Math.max(0, left);
  if (right > view.scrollLeft + view.clientWidth) {
    return right - view.clientWidth;
  }
  return view.scrollLeft;
}
