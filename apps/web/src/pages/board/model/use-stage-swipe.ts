import {
  type PointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { ApplicationStatus } from '@/entities/application';
import { useMediaQuery } from '@/shared/lib';
import { createDragClickGuard } from './drag-click-guard';
import {
  getAdjacentStage,
  getFollowOffset,
  getSwipeDirection,
  getSwipeIntent,
  isAtScreenEdge,
  type SwipeDirection,
} from './stage-swipe';

/** How long the content takes to move back to rest after a touch that did not swipe. */
const SWIPE_RETURN_MS = 200;
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

interface Gesture {
  pointerId: number;
  /** The stage on screen when the touch began; a change of stage ends the gesture. */
  stage: ApplicationStatus;
  startX: number;
  startY: number;
  intent: 'undecided' | 'horizontal' | 'vertical';
  /** True once the content has moved with the finger, so a release must bring it back. */
  followed: boolean;
}

export interface StageSwipeOptions {
  /** The stage on screen; a swipe moves from it to a neighbour. */
  stage: ApplicationStatus;
  /** Called with the neighbour stage when a swipe is recognised and a neighbour exists. */
  onSwipe: (next: ApplicationStatus, direction: SwipeDirection) => void;
  /** The element that moves with the finger: the content of the stage. */
  contentRef: RefObject<HTMLElement | null>;
}

/** The handlers to spread on the element that holds the stage panel. */
export interface StageSwipeHandlers {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
}

/** True while the page is pinch-zoomed in; a two-finger zoom is not a swipe. */
function isZoomed(): boolean {
  // `visualViewport` may be missing (older browsers, jsdom); then the page is not zoomed.
  return (window.visualViewport?.scale ?? 1) > 1;
}

/**
 * Swipe between stages on touch screens. While a touch moves clearly sideways, the content of the
 * stage follows the finger. The swipe is read when the finger lifts: a touch that moved far enough
 * sideways moves to the neighbour stage. Any other release, and a cancelled touch, moves the content
 * back to rest. The pointer is never captured: a touch keeps sending its events after it leaves the
 * panel, and the page keeps its vertical scroll because the panel has `touch-action: pan-y`. The tabs
 * stay the way to change the stage without a gesture.
 */
export function useStageSwipe({
  stage,
  onSwipe,
  contentRef,
}: StageSwipeOptions): StageSwipeHandlers {
  const gestureRef = useRef<Gesture | null>(null);
  const returnTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  // Under reduced motion the content does not follow the finger and does not animate back; the
  // stage change itself still works.
  const reducedMotion = useMediaQuery(REDUCED_MOTION_QUERY);
  // A precaution for the card links only: after a recognised swipe, a click on a link is stopped. It
  // is not the protection of the Move button, which a swipe cannot end on. If the stage change
  // unmounts the touched card, `touchend` never reaches the window; the next pointerdown then
  // disarms the guard, so it cannot stay armed.
  const [clickGuard] = useState(() => createDragClickGuard());
  useEffect(
    () => () => {
      clickGuard.dispose();
      clearTimeout(returnTimerRef.current);
    },
    [clickGuard],
  );

  /** Cancels a running return; the caller sets the new transform. */
  function stopReturn() {
    clearTimeout(returnTimerRef.current);
    returnTimerRef.current = undefined;
    const content = contentRef.current;
    if (content !== null) content.style.transition = '';
  }

  /** Puts the content at `offset` with no transition: the finger is moving it. */
  function followTo(offset: number) {
    stopReturn();
    const content = contentRef.current;
    if (content !== null) content.style.transform = `translateX(${offset}px)`;
  }

  /** Moves the content back to rest over SWIPE_RETURN_MS, then removes the inline transform. */
  function animateBack() {
    const content = contentRef.current;
    if (content === null) return;
    clearTimeout(returnTimerRef.current);
    content.style.transition = `transform ${SWIPE_RETURN_MS}ms ease-out`;
    content.style.transform = 'translateX(0px)';
    returnTimerRef.current = setTimeout(() => {
      returnTimerRef.current = undefined;
      content.style.transition = '';
      content.style.transform = '';
    }, SWIPE_RETURN_MS);
  }

  /** Removes any offset at once, before the stage changes and the content is replaced. */
  function resetAtOnce() {
    stopReturn();
    const content = contentRef.current;
    if (content !== null) content.style.transform = '';
  }

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    // Every press that reaches the panel ends the gesture in progress. A second finger (not primary)
    // that lands on the panel drops the swipe of the first one and brings the content back. A new
    // touch starts from scratch. A second finger that lands outside the panel is not seen here.
    const previous = gestureRef.current;
    gestureRef.current = null;
    if (previous?.followed) animateBack();
    if (!event.isPrimary || event.pointerType !== 'touch') return;
    if (isZoomed() || isAtScreenEdge(event.clientX, window.innerWidth)) return;
    gestureRef.current = {
      pointerId: event.pointerId,
      stage,
      startX: event.clientX,
      startY: event.clientY,
      intent: 'undecided',
      followed: false,
    };
  }

  function onPointerMove(event: PointerEvent<HTMLElement>) {
    const gesture = gestureRef.current;
    if (gesture === null || gesture.pointerId !== event.pointerId) return;
    // The stage changed during the touch (a Back or a link): the new content starts at rest.
    if (gesture.stage !== stage) {
      gestureRef.current = null;
      return;
    }
    if (reducedMotion) return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (gesture.intent === 'undecided') {
      gesture.intent = getSwipeIntent(dx, dy);
    }
    if (gesture.intent !== 'horizontal') return;
    const direction: SwipeDirection = dx < 0 ? 'next' : 'previous';
    const resisted = getAdjacentStage(stage, direction) === null;
    const offset = getFollowOffset(dx, resisted);
    if (offset !== 0) gesture.followed = true;
    if (!gesture.followed) return;
    followTo(offset);
  }

  function onPointerUp(event: PointerEvent<HTMLElement>) {
    // Another pointer's release leaves the gesture alone; only the touch that began it ends it.
    const gesture = gestureRef.current;
    if (gesture === null || gesture.pointerId !== event.pointerId) return;
    gestureRef.current = null;
    if (gesture.stage !== stage) return;
    const direction = getSwipeDirection(
      event.clientX - gesture.startX,
      event.clientY - gesture.startY,
    );
    if (direction === null) {
      if (gesture.followed) animateBack();
      return;
    }
    clickGuard.start();
    const next = getAdjacentStage(stage, direction);
    if (next === null) {
      // A swipe past the first or the last stage changes nothing; the content goes back.
      if (gesture.followed) animateBack();
      return;
    }
    resetAtOnce();
    onSwipe(next, direction);
  }

  function onPointerCancel(event: PointerEvent<HTMLElement>) {
    // The browser took the touch (a scroll began, or the call was interrupted): no swipe.
    const gesture = gestureRef.current;
    if (gesture === null || gesture.pointerId !== event.pointerId) return;
    gestureRef.current = null;
    if (gesture.followed) animateBack();
  }

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel };
}
