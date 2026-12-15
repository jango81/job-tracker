/**
 * How long the guard stays after the button is released. The browser fires the click right after
 * the release, so the guard only has to outlast that one event.
 */
export const DRAG_CLICK_GUARD_MS = 50;

export interface DragClickGuard {
  /** Arms the guard at the start of a mouse or touch drag. Does nothing while it is armed. */
  start(): void;
  /** Disarms the guard and removes its listeners. Used on unmount. */
  dispose(): void;
}

const RELEASE_EVENTS = ['mouseup', 'touchend', 'touchcancel'] as const;

/**
 * Stops the click that a mouse or touch drag leaves behind, so the browser does not follow the
 * card's link. dnd kit stops propagation on `document` only, which is too late for the link, so the
 * click is stopped with a capture listener on `window`.
 *
 * The guard is armed from `start()` until `DRAG_CLICK_GUARD_MS` after the next release. Escape
 * during a drag does not disarm it, because the button is still held and the click still follows.
 * A new `pointerdown` disarms it at once, so a release that was never seen cannot swallow a later
 * ordinary click. Clicks without a pointer (`detail` 0: Enter on the link, assistive technology) always
 * pass, so a guard left armed cannot block them.
 */
export function createDragClickGuard(target: Window = window): DragClickGuard {
  let armed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function swallowClick(event: Event) {
    // A click from the keyboard or an assistive technology has no detail (0). The release of a mouse
    // or touch drag always has one (1 or more), so only those are stopped.
    if (event instanceof MouseEvent && event.detail === 0) return;
    event.preventDefault();
  }

  function onRelease() {
    clearTimeout(timer);
    timer = setTimeout(disarm, DRAG_CLICK_GUARD_MS);
  }

  function onPointerDown() {
    disarm();
  }

  function disarm() {
    clearTimeout(timer);
    timer = undefined;
    if (!armed) return;
    armed = false;
    target.removeEventListener('click', swallowClick, true);
    target.removeEventListener('pointerdown', onPointerDown, true);
    for (const type of RELEASE_EVENTS) {
      target.removeEventListener(type, onRelease, true);
    }
  }

  return {
    start() {
      if (armed) return;
      armed = true;
      target.addEventListener('click', swallowClick, true);
      target.addEventListener('pointerdown', onPointerDown, true);
      for (const type of RELEASE_EVENTS) {
        target.addEventListener(type, onRelease, true);
      }
    },
    dispose: disarm,
  };
}
