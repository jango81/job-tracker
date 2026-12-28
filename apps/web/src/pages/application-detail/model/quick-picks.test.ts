import { afterEach, describe, expect, it, vi } from 'vitest';
import { quickPicks } from './quick-picks';

afterEach(() => {
  vi.unstubAllEnvs();
});

/** The labels and dates of the picks for a day, as the dialog shows them. */
function picksOn(year: number, month: number, day: number, hour = 10) {
  return quickPicks(new Date(year, month, day, hour, 0)).map(
    ({ label, date }) => [label, date],
  );
}

describe('quickPicks', () => {
  it('leaves out the Friday pick from a Thursday, when Tomorrow is that Friday', () => {
    // Thursday 2026-11-12: Tomorrow is Friday, so the Friday pick is the same day and is left out.
    expect(picksOn(2026, 10, 12)).toStrictEqual([
      ['Tomorrow', '2026-11-13'],
      ['Next Mon, Nov 16', '2026-11-16'],
    ]);
  });

  it('takes the Friday of the next week on a Friday, never the same day', () => {
    // Friday 2026-11-13: the next Friday is 2026-11-20, and Monday is 2026-11-16.
    expect(picksOn(2026, 10, 13)).toStrictEqual([
      ['Tomorrow', '2026-11-14'],
      ['Fri, Nov 20', '2026-11-20'],
      ['Next Mon, Nov 16', '2026-11-16'],
    ]);
  });

  it('shows only Tomorrow and the next Friday on a Sunday, Monday being Tomorrow', () => {
    // Sunday 2026-11-15: Tomorrow is Monday, so the Monday pick is left out.
    expect(picksOn(2026, 10, 15)).toStrictEqual([
      ['Tomorrow', '2026-11-16'],
      ['Fri, Nov 20', '2026-11-20'],
    ]);
  });

  it('takes the Monday of the next week on a Monday', () => {
    // Monday 2026-11-16: the next Monday is 2026-11-23.
    expect(picksOn(2026, 10, 16)).toStrictEqual([
      ['Tomorrow', '2026-11-17'],
      ['Fri, Nov 20', '2026-11-20'],
      ['Next Mon, Nov 23', '2026-11-23'],
    ]);
  });

  it('crosses the end of the month and the year', () => {
    // Thursday 2026-12-31: Tomorrow is Friday 2027-01-01, the same day as the Friday pick.
    expect(picksOn(2026, 11, 31)).toStrictEqual([
      ['Tomorrow', '2027-01-01'],
      ['Next Mon, Jan 4', '2027-01-04'],
    ]);
  });

  it('counts the calendar days across a DST change in a zone that has one', () => {
    vi.stubEnv('TZ', 'Europe/Helsinki');

    // Friday 2026-03-27 and Monday 2026-03-30 in Helsinki; the clocks change on 2026-03-29.
    expect(picksOn(2026, 2, 27)).toStrictEqual([
      ['Tomorrow', '2026-03-28'],
      ['Fri, Apr 3', '2026-04-03'],
      ['Next Mon, Mar 30', '2026-03-30'],
    ]);
  });
});
