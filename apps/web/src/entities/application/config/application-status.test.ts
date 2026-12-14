import { describe, expect, it } from 'vitest';
import { APPLICATION_STATUS_TONES } from './application-status';

describe('APPLICATION_STATUS_TONES', () => {
  it('gives every status the tone of its stage color', () => {
    expect(APPLICATION_STATUS_TONES).toEqual({
      wishlist: 'teal',
      applied: 'neutral',
      screening: 'blue',
      interview: 'violet',
      offer: 'green',
      rejected: 'muted',
    });
  });
});
