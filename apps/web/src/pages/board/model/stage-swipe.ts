import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
} from '@/entities/application';

/** The shortest horizontal movement, in pixels, that counts as a swipe. */
const SWIPE_MIN_DISTANCE_PX = 50;
/** The horizontal movement must be at least this many times the vertical one, so a scroll is not a swipe. */
const SWIPE_MIN_RATIO = 1.5;
/** A press this close to either screen edge belongs to the browser's back gesture, not to the board. */
const SCREEN_EDGE_PX = 24;

export type SwipeDirection = 'next' | 'previous';

/**
 * The direction of a finished swipe, or null when the movement is no swipe. A swipe to the left
 * goes to the next stage, a swipe to the right to the previous one.
 */
export function getSwipeDirection(
  dx: number,
  dy: number,
): SwipeDirection | null {
  const horizontal = Math.abs(dx);
  if (horizontal < SWIPE_MIN_DISTANCE_PX) return null;
  if (horizontal < SWIPE_MIN_RATIO * Math.abs(dy)) return null;
  return dx < 0 ? 'next' : 'previous';
}

/** True when a press at `x` is within the edge band of the screen, on either side. */
export function isAtScreenEdge(x: number, viewportWidth: number): boolean {
  return x <= SCREEN_EDGE_PX || x >= viewportWidth - SCREEN_EDGE_PX;
}

/**
 * The stage a swipe goes to, in status order. There is no wrap: the first and the last stage have
 * no neighbour on one side, and null is returned there.
 */
export function getAdjacentStage(
  stage: ApplicationStatus,
  direction: SwipeDirection,
): ApplicationStatus | null {
  const index = APPLICATION_STATUSES.indexOf(stage);
  const target = direction === 'next' ? index + 1 : index - 1;
  return APPLICATION_STATUSES[target] ?? null;
}
