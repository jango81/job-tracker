import { describe, expect, it } from 'vitest';
import { describeStatusChange } from './status-change-text';

describe('describeStatusChange', () => {
  it('describes the creation of an application as "Created in" its stage', () => {
    expect(
      describeStatusChange({ fromStatus: null, toStatus: 'wishlist' }),
    ).toBe('Created in Wishlist');
  });

  it('describes a move forward to the next stage', () => {
    expect(
      describeStatusChange({ fromStatus: 'screening', toStatus: 'interview' }),
    ).toBe('Moved from Screening to Interview');
  });

  it('describes a move back to an earlier stage', () => {
    expect(
      describeStatusChange({ fromStatus: 'offer', toStatus: 'interview' }),
    ).toBe('Moved from Offer to Interview');
  });
});
