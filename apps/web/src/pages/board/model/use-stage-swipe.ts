import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { ApplicationStatus } from '@/entities/application';
import { createDragClickGuard } from './drag-click-guard';
import {
  getAdjacentStage,
  getSwipeDirection,
  isAtScreenEdge,
  type SwipeDirection,
} from './stage-swipe';

interface Gesture {
  pointerId: number;
  startX: number;
  startY: number;
}

export interface StageSwipeOptions {
  /** The stage on screen; a swipe moves from it to a neighbour. */
  stage: ApplicationStatus;
  /** Called with the neighbour stage when a swipe is recognised and a neighbour exists. */
  onSwipe: (next: ApplicationStatus, direction: SwipeDirection) => void;
}

/** The handlers to spread on the element that holds the stage panel. */
export interface StageSwipeHandlers {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
}

/** True while the page is pinch-zoomed in; a two-finger zoom is not a swipe. */
function isZoomed(): boolean {
  // `visualViewport` may be missing (older browsers, jsdom); then the page is not zoomed.
  return (window.visualViewport?.scale ?? 1) > 1;
}

/**
 * Swipe between stages on touch screens. The gesture is read when the finger lifts: a touch that
 * moved far enough sideways and clearly more sideways than up or down moves to the neighbour stage.
 * The hook only listens to pointer down, up and cancel (no move, no capture), so the page keeps its
 * own vertical scroll. The tabs stay the way to change the stage without a gesture.
 */
export function useStageSwipe({
  stage,
  onSwipe,
}: StageSwipeOptions): StageSwipeHandlers {
  const gestureRef = useRef<Gesture | null>(null);
  // A precaution for the card links only: after a recognised swipe, a click on a link is stopped. It
  // is not the protection of the Move button, which a swipe cannot end on (see the docs). If the
  // stage change unmounts the touched card, `touchend` never reaches the window; the next pointerdown
  // then disarms the guard, so it cannot stay armed.
  const [clickGuard] = useState(() => createDragClickGuard());
  useEffect(() => () => clickGuard.dispose(), [clickGuard]);

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    // Every press that reaches the panel ends the gesture in progress: a second finger (not primary)
    // that lands on the panel cancels the swipe of the first one, and a new touch starts from scratch.
    // A second finger that lands outside the panel is not seen here, so it does not drop the gesture.
    gestureRef.current = null;
    if (!event.isPrimary || event.pointerType !== 'touch') return;
    if (isZoomed() || isAtScreenEdge(event.clientX, window.innerWidth)) return;
    gestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
    };
  }

  function onPointerUp(event: PointerEvent<HTMLElement>) {
    const gesture = gestureRef.current;
    gestureRef.current = null;
    if (gesture === null || gesture.pointerId !== event.pointerId) return;
    const direction = getSwipeDirection(
      event.clientX - gesture.startX,
      event.clientY - gesture.startY,
    );
    if (direction === null) return;
    clickGuard.start();
    const next = getAdjacentStage(stage, direction);
    if (next !== null) onSwipe(next, direction);
  }

  function onPointerCancel() {
    // The browser took the touch (a scroll began, or the call was interrupted): no swipe.
    gestureRef.current = null;
  }

  return { onPointerDown, onPointerUp, onPointerCancel };
}
