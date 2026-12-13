import { describe, expect, it } from 'vitest';
import {
  SWIPE_CLOSE_DISTANCE,
  shouldCloseSwipe,
  swipeIntent,
  swipeOffset,
} from './swipe-to-close';

describe('swipeIntent', () => {
  it('stays undecided for a small move', () => {
    expect(swipeIntent(3, 1)).toBe('undecided');
  });

  it('is horizontal for a rightward move that is more horizontal than vertical', () => {
    expect(swipeIntent(20, 4)).toBe('horizontal');
  });

  it('is abandoned for a vertical move, so the page can scroll', () => {
    expect(swipeIntent(4, 30)).toBe('abandoned');
  });

  it('is abandoned for a move to the left', () => {
    expect(swipeIntent(-15, 0)).toBe('abandoned');
  });

  it('is horizontal when the move is diagonal but mostly to the right', () => {
    expect(swipeIntent(12, 11)).toBe('horizontal');
  });
});

describe('swipeOffset', () => {
  it('follows a rightward move', () => {
    expect(swipeOffset(42)).toBe(42);
  });

  it('never moves the sheet to the left of its resting place', () => {
    expect(swipeOffset(-30)).toBe(0);
  });
});

describe('shouldCloseSwipe', () => {
  it('does not close at the distance itself', () => {
    expect(shouldCloseSwipe(SWIPE_CLOSE_DISTANCE)).toBe(false);
  });

  it('closes past the distance', () => {
    expect(shouldCloseSwipe(SWIPE_CLOSE_DISTANCE + 1)).toBe(true);
  });

  it('snaps back for a short drag', () => {
    expect(shouldCloseSwipe(40)).toBe(false);
  });
});
