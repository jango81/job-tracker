import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createDragClickGuard,
  DRAG_CLICK_GUARD_MS,
  type DragClickGuard,
} from './drag-click-guard';

/**
 * Dispatches a pointer click on the window and reports whether it was prevented. A pointer click has
 * `detail` 1, as a browser sets it; a click from the keyboard has 0 (see the keyboard case below).
 */
function clickPrevented(detail = 1): boolean {
  return !window.dispatchEvent(
    new MouseEvent('click', { cancelable: true, detail }),
  );
}

function release(type: 'mouseup' | 'touchend' | 'touchcancel') {
  window.dispatchEvent(new Event(type));
}

describe('createDragClickGuard', () => {
  let guard: DragClickGuard;

  beforeEach(() => {
    vi.useFakeTimers();
    guard = createDragClickGuard(window);
  });

  afterEach(() => {
    guard.dispose();
    vi.useRealTimers();
  });

  it('prevents the click that follows the release of a mouse drag', () => {
    guard.start();
    release('mouseup');
    vi.advanceTimersByTime(DRAG_CLICK_GUARD_MS - 1);

    expect(clickPrevented()).toBe(true);
  });

  it.each(['mouseup', 'touchend', 'touchcancel'] as const)(
    'disarms %s after the guard delay',
    (type) => {
      guard.start();
      release(type);
      vi.advanceTimersByTime(DRAG_CLICK_GUARD_MS);

      expect(clickPrevented()).toBe(false);
    },
  );

  it('keeps guarding while the button is held after Escape cancels the drag', () => {
    guard.start();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    vi.advanceTimersByTime(10_000);

    expect(clickPrevented()).toBe(true);
  });

  it('never swallows a later ordinary click', () => {
    guard.start();
    release('mouseup');
    vi.advanceTimersByTime(DRAG_CLICK_GUARD_MS);

    expect(clickPrevented()).toBe(false);
    expect(clickPrevented()).toBe(false);
  });

  it('restarts the delay when another release arrives', () => {
    guard.start();
    release('mouseup');
    vi.advanceTimersByTime(DRAG_CLICK_GUARD_MS - 10);
    release('touchend');
    vi.advanceTimersByTime(DRAG_CLICK_GUARD_MS - 1);

    expect(clickPrevented()).toBe(true);
  });

  it('disarms at once on a new press, so a missed release cannot swallow a later click', () => {
    guard.start();
    window.dispatchEvent(new Event('pointerdown'));

    expect(clickPrevented()).toBe(false);
  });

  it('removes its listeners when disposed, even before the release', () => {
    guard.start();
    guard.dispose();

    expect(clickPrevented()).toBe(false);
  });

  it('lets a click without a pointer (detail 0) through while armed', () => {
    guard.start();
    release('mouseup');

    expect(clickPrevented(0)).toBe(false);
    expect(clickPrevented(1)).toBe(true);
  });

  it('does not prevent any click when it was never started', () => {
    expect(clickPrevented()).toBe(false);
  });
});
