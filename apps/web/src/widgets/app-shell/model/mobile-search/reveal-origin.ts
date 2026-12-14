import type { FullScreenReveal } from '@/shared/ui';

/** The part of a rectangle the reveal needs. A `DOMRect` has all of it. */
export type TriggerRect = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;

/**
 * The circle a layer grows from: the center of the button that opened it. The radius reaches the
 * farthest corner of the viewport. Without a rectangle the center of the viewport is used.
 */
export function revealFrom(
  rect: TriggerRect | null,
  viewport: { width: number; height: number },
): FullScreenReveal {
  const x = rect ? rect.left + rect.width / 2 : viewport.width / 2;
  const y = rect ? rect.top + rect.height / 2 : viewport.height / 2;
  const radius = Math.hypot(
    Math.max(x, viewport.width - x),
    Math.max(y, viewport.height - y),
  );
  return { x, y, radius };
}
