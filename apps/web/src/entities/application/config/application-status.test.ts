import { describe, expect, it } from 'vitest';
import {
  APPLICATION_STATUS_TONES,
  isApplicationStatus,
} from './application-status';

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

describe('isApplicationStatus', () => {
  it.each([
    'wishlist',
    'applied',
    'screening',
    'interview',
    'offer',
    'rejected',
  ])('accepts the stage %s', (value) => {
    expect(isApplicationStatus(value)).toBe(true);
  });

  it.each([
    { where: 'an unknown string', value: 'hired' },
    { where: 'a different case', value: 'Interview' },
    { where: 'an empty string', value: '' },
    { where: 'the Stages region id', value: 'stages-region' },
    { where: 'a column list id', value: 'applied-cards' },
    { where: 'null', value: null },
    { where: 'undefined', value: undefined },
    { where: 'a number', value: 1 },
  ])('rejects $where', ({ value }) => {
    expect(isApplicationStatus(value)).toBe(false);
  });
});
