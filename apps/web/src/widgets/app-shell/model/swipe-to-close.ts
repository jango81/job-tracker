/** Distance in pixels a sheet must be dragged to the right before a release closes it. */
export const SWIPE_CLOSE_DISTANCE = 90;

/** Horizontal movement before a gesture counts as a swipe. */
const SWIPE_START_DISTANCE = 8;
/** Vertical movement (or a leftward move) before a gesture is left to the page, such as a scroll. */
const SWIPE_ABANDON_DISTANCE = 10;

/**
 * What a gesture has turned out to be: still undecided, a horizontal drag that moves the sheet, or
 * something else (a vertical scroll, a move to the left), which the sheet ignores.
 */
export type SwipeIntent = 'undecided' | 'horizontal' | 'abandoned';

/** The intent of a gesture from its movement since the press (dx, dy in pixels). */
export function swipeIntent(dx: number, dy: number): SwipeIntent {
  if (dx > SWIPE_START_DISTANCE && Math.abs(dx) > Math.abs(dy)) {
    return 'horizontal';
  }
  if (Math.abs(dy) > SWIPE_ABANDON_DISTANCE || dx < -SWIPE_ABANDON_DISTANCE) {
    return 'abandoned';
  }
  return 'undecided';
}

/** The sheet only moves to the right, never past its resting place. */
export function swipeOffset(dx: number): number {
  return Math.max(0, dx);
}

/** A release closes the sheet only past the distance; otherwise it snaps back. */
export function shouldCloseSwipe(offset: number): boolean {
  return offset > SWIPE_CLOSE_DISTANCE;
}
