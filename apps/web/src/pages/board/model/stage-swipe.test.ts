import { describe, expect, it } from 'vitest';
import {
  getAdjacentStage,
  getFollowOffset,
  getSwipeDirection,
  getSwipeIntent,
  isAtScreenEdge,
} from './stage-swipe';

describe('getSwipeDirection', () => {
  it('reads a long horizontal move to the left as next, and to the right as previous', () => {
    expect(getSwipeDirection(-80, 0)).toBe('next');
    expect(getSwipeDirection(80, 0)).toBe('previous');
  });

  it('needs at least 50 px: 49 px is no swipe and 50 px is', () => {
    expect(getSwipeDirection(-49, 0)).toBeNull();
    expect(getSwipeDirection(49, 0)).toBeNull();
    expect(getSwipeDirection(-50, 0)).toBe('next');
    expect(getSwipeDirection(50, 0)).toBe('previous');
  });

  it('needs the horizontal move to be 1.5 times the vertical one, on each side of the ratio', () => {
    // 60 px across and 39 px down: 60 >= 1.5 * 39 (58.5), so a swipe.
    expect(getSwipeDirection(-60, 39)).toBe('next');
    // 60 px across and 41 px down: 60 < 1.5 * 41 (61.5), so no swipe.
    expect(getSwipeDirection(-60, 41)).toBeNull();
    expect(getSwipeDirection(60, -41)).toBeNull();
  });

  it('is no swipe for a vertical move, however long', () => {
    expect(getSwipeDirection(0, 300)).toBeNull();
    expect(getSwipeDirection(10, -200)).toBeNull();
  });

  it('is no swipe for no movement', () => {
    expect(getSwipeDirection(0, 0)).toBeNull();
  });
});

describe('isAtScreenEdge', () => {
  it('is true within 24 px of the left edge and false just beyond it', () => {
    expect(isAtScreenEdge(0, 390)).toBe(true);
    expect(isAtScreenEdge(24, 390)).toBe(true);
    expect(isAtScreenEdge(25, 390)).toBe(false);
  });

  it('is true within 24 px of the right edge and false just beyond it', () => {
    expect(isAtScreenEdge(390, 390)).toBe(true);
    expect(isAtScreenEdge(366, 390)).toBe(true);
    expect(isAtScreenEdge(365, 390)).toBe(false);
  });

  it('is false in the middle of the screen', () => {
    expect(isAtScreenEdge(195, 390)).toBe(false);
  });
});

describe('getAdjacentStage', () => {
  it('returns the neighbour in status order for each direction', () => {
    expect(getAdjacentStage('applied', 'next')).toBe('screening');
    expect(getAdjacentStage('applied', 'previous')).toBe('wishlist');
    expect(getAdjacentStage('interview', 'next')).toBe('offer');
  });

  it('returns null past the first stage and past the last one, without wrapping', () => {
    expect(getAdjacentStage('wishlist', 'previous')).toBeNull();
    expect(getAdjacentStage('rejected', 'next')).toBeNull();
  });
});

describe('getSwipeIntent', () => {
  it('stays undecided while both axes are under 10 px', () => {
    expect(getSwipeIntent(0, 0)).toBe('undecided');
    expect(getSwipeIntent(-9, 9)).toBe('undecided');
  });

  it('follows a clearly sideways move from 10 px on', () => {
    expect(getSwipeIntent(-10, 0)).toBe('horizontal');
    // 30 px across and 19 px down: 30 >= 1.5 * 19 (28.5).
    expect(getSwipeIntent(30, 19)).toBe('horizontal');
  });

  it('leaves a move to the page once it is not clearly sideways', () => {
    expect(getSwipeIntent(0, 12)).toBe('vertical');
    // 30 px across and 21 px down: 30 < 1.5 * 21 (31.5).
    expect(getSwipeIntent(-30, 21)).toBe('vertical');
  });
});

describe('getFollowOffset', () => {
  it('is 0 up to the 10 px where following starts, so there is no jump', () => {
    expect(getFollowOffset(0, false)).toBe(0);
    expect(getFollowOffset(-10, false)).toBe(0);
    expect(getFollowOffset(10, false)).toBe(0);
  });

  it('moves 1:1 beyond that point, in the direction of the finger', () => {
    expect(getFollowOffset(-40, false)).toBe(-30);
    expect(getFollowOffset(40, false)).toBe(30);
  });

  it('moves at a quarter of the distance when there is no neighbour', () => {
    expect(getFollowOffset(-50, true)).toBe(-10);
    expect(getFollowOffset(50, true)).toBe(10);
  });
});
