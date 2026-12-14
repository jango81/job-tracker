import { useRef, useState, type PointerEvent, type MouseEvent } from 'react';
import {
  shouldCloseSwipe,
  swipeIntent,
  swipeOffset,
  type SwipeIntent,
} from './swipe-to-close';

interface Gesture {
  pointerId: number;
  startX: number;
  startY: number;
  intent: SwipeIntent;
  offset: number;
}

/** The handlers and the state of a sheet that closes on a swipe to the right. */
export interface SwipeToClose {
  /** How far the sheet is dragged to the right, in pixels; 0 at rest. */
  offset: number;
  /** True while a horizontal drag is in progress (the sheet must not animate then). */
  dragging: boolean;
  /** Back to rest, for example when the sheet opens again. */
  reset: () => void;
  /** Spread onto the sheet panel. */
  handlers: {
    onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    onPointerMove: (event: PointerEvent<HTMLElement>) => void;
    onPointerUp: (event: PointerEvent<HTMLElement>) => void;
    onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
    /** Swallows the click that ends a horizontal drag, so no item is followed by accident. */
    onClickCapture: (event: MouseEvent<HTMLElement>) => void;
  };
}

/**
 * Drag-to-close for a panel on the right edge. A horizontal drag to the right moves the panel with
 * the pointer; a release past the close distance calls `onClose`, any other release snaps back.
 * Vertical gestures are left alone so the page still scrolls.
 */
export function useSwipeToClose({
  onClose,
}: {
  onClose: () => void;
}): SwipeToClose {
  const gestureRef = useRef<Gesture | null>(null);
  const suppressClickRef = useRef(false);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);

  function finish(gesture: Gesture, close: boolean) {
    gestureRef.current = null;
    if (gesture.intent !== 'horizontal') {
      return;
    }
    // A drag must not end in a click on whatever is under the pointer, even when it closes the
    // sheet; the flag lives for one task, which is after the click that follows the release.
    suppressClickRef.current = true;
    setTimeout(() => {
      suppressClickRef.current = false;
    }, 0);
    setDragging(false);
    if (close && shouldCloseSwipe(gesture.offset)) {
      // The offset stays where the drag left it: the panel leaves from there.
      onClose();
      return;
    }
    setOffset(0);
  }

  return {
    offset,
    dragging,
    reset: () => {
      setOffset(0);
      setDragging(false);
    },
    handlers: {
      onPointerDown: (event) => {
        if (event.pointerType === 'mouse' && event.button !== 0) {
          return;
        }
        gestureRef.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          intent: 'undecided',
          offset: 0,
        };
      },
      onPointerMove: (event) => {
        const gesture = gestureRef.current;
        if (!gesture || gesture.pointerId !== event.pointerId) {
          return;
        }
        const dx = event.clientX - gesture.startX;
        const dy = event.clientY - gesture.startY;
        if (gesture.intent === 'undecided') {
          gesture.intent = swipeIntent(dx, dy);
          if (gesture.intent !== 'horizontal') {
            return;
          }
          // Keep the drag even when the pointer leaves the panel.
          event.currentTarget.setPointerCapture(event.pointerId);
          setDragging(true);
        }
        if (gesture.intent !== 'horizontal') {
          return;
        }
        gesture.offset = swipeOffset(dx);
        setOffset(gesture.offset);
      },
      onPointerUp: (event) => {
        const gesture = gestureRef.current;
        if (!gesture || gesture.pointerId !== event.pointerId) {
          return;
        }
        finish(gesture, true);
      },
      onPointerCancel: (event) => {
        const gesture = gestureRef.current;
        if (!gesture || gesture.pointerId !== event.pointerId) {
          return;
        }
        finish(gesture, false);
      },
      onClickCapture: (event) => {
        if (suppressClickRef.current) {
          event.preventDefault();
          event.stopPropagation();
        }
      },
    },
  };
}
