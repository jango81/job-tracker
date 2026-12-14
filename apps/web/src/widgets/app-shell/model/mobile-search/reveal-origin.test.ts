import { describe, expect, it } from 'vitest';
import { revealFrom } from './reveal-origin';

const PHONE = { width: 390, height: 844 };

describe('revealFrom', () => {
  it('centers the circle on the button', () => {
    const reveal = revealFrom(
      { left: 300, top: 8, width: 44, height: 44 },
      PHONE,
    );

    expect(reveal.x).toBe(322);
    expect(reveal.y).toBe(30);
  });

  it('reaches the farthest corner of the viewport, so the circle covers the screen', () => {
    const reveal = revealFrom(
      { left: 300, top: 8, width: 44, height: 44 },
      PHONE,
    );

    // The farthest corner from (322, 30) is the bottom-left one: (0, 844).
    expect(reveal.radius).toBeCloseTo(Math.hypot(322, 814), 5);
  });

  it('starts from the center of the viewport when the button cannot be measured', () => {
    expect(revealFrom(null, PHONE)).toEqual({
      x: 195,
      y: 422,
      radius: Math.hypot(195, 422),
    });
  });
});
