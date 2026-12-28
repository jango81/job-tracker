import { describe, expect, it } from 'vitest';
import { formatResetTime } from './reset-time';

describe('formatResetTime', () => {
  it('shows the hour and the minute in the local time zone', () => {
    const local = new Date(2026, 11, 29, 2, 0).toISOString();

    expect(formatResetTime(local, 'en-GB')).toBe('02:00');
  });
});
