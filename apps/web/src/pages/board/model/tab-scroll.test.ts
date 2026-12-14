import { describe, expect, it } from 'vitest';
import { horizontalScrollTo } from './tab-scroll';

// A 300 px row showing its first 300 px; each tab is 100 px wide and starts 16 px in.
const VIEW = { scrollLeft: 0, clientWidth: 300 };

describe('horizontalScrollTo', () => {
  it('does not scroll when the tab is already in view with its margin', () => {
    expect(horizontalScrollTo(VIEW, { offsetLeft: 16, offsetWidth: 100 })).toBe(
      0,
    );
  });

  it('scrolls left so the tab starts at the margin when it is cut off on the left', () => {
    expect(
      horizontalScrollTo(
        { scrollLeft: 200, clientWidth: 300 },
        { offsetLeft: 150, offsetWidth: 100 },
      ),
    ).toBe(134);
  });

  it('scrolls right so the tab ends at the margin when it is cut off on the right', () => {
    expect(
      horizontalScrollTo(VIEW, { offsetLeft: 250, offsetWidth: 100 }),
    ).toBe(66);
  });

  it('never scrolls to a negative offset', () => {
    expect(
      horizontalScrollTo(
        { scrollLeft: 40, clientWidth: 300 },
        { offsetLeft: 0, offsetWidth: 100 },
      ),
    ).toBe(0);
  });
});
