import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  formatNextStepDate,
  formatNextStepLabel,
  getNextStepTone,
  type NextStepTone,
} from './next-step';

// [now, step, tone, label], all ISO strings with an offset.
type ZoneCase = [string, string, NextStepTone, string];

// Tuesday, 15:00 local time.
const NOW = new Date(2026, 10, 10, 15, 0);

describe('next-step tone and label', () => {
  it.each([
    [
      'yesterday 23:59',
      new Date(2026, 10, 9, 23, 59),
      'overdue',
      'Overdue · Nov 9',
    ],
    ['today 00:00', new Date(2026, 10, 10, 0, 0), 'soon', 'Today'],
    [
      'today 09:00, earlier than now',
      new Date(2026, 10, 10, 9, 0),
      'soon',
      'Today',
    ],
    ['today 23:59', new Date(2026, 10, 10, 23, 59), 'soon', 'Today'],
    ['tomorrow 00:00', new Date(2026, 10, 11, 0, 0), 'soon', 'Tomorrow'],
    ['+2 days 23:59', new Date(2026, 10, 12, 23, 59), 'soon', 'Thu, Nov 12'],
    ['+3 days 00:00', new Date(2026, 10, 13, 0, 0), 'later', 'Fri, Nov 13'],
    ['+6 days', new Date(2026, 10, 16, 12, 0), 'later', 'Mon, Nov 16'],
    ['+7 days', new Date(2026, 10, 17, 12, 0), 'later', 'Nov 17'],
    ['no date', null, 'none', 'No next step'],
  ] as const)('%s', (_name, step, tone, label) => {
    expect(getNextStepTone(step, NOW)).toBe(tone);
    expect(formatNextStepLabel(step, NOW)).toBe(label);
  });

  it.each([
    [
      'tomorrow across the year boundary',
      new Date(2027, 0, 1, 0, 0),
      'soon',
      'Tomorrow',
    ],
    [
      '+2 days across the year boundary',
      new Date(2027, 0, 2, 8, 0),
      'soon',
      'Sat, Jan 2',
    ],
    [
      '+7 days across the year boundary',
      new Date(2027, 0, 7, 8, 0),
      'later',
      'Jan 7',
    ],
  ] as const)('%s', (_name, step, tone, label) => {
    const now = new Date(2026, 11, 31, 12, 0);
    expect(getNextStepTone(step, now)).toBe(tone);
    expect(formatNextStepLabel(step, now)).toBe(label);
  });

  it('marks the last day of the old year as overdue on January 1', () => {
    const now = new Date(2027, 0, 1, 12, 0);
    const step = new Date(2026, 11, 31, 23, 59);
    expect(getNextStepTone(step, now)).toBe('overdue');
    expect(formatNextStepLabel(step, now)).toBe('Overdue · Dec 31');
  });
});

describe('formatNextStepDate', () => {
  it.each([
    ['a date in the past', new Date(2026, 10, 6, 12, 0), 'Nov 6'],
    ['a date within a week', new Date(2026, 10, 13, 12, 0), 'Nov 13'],
    ['a date far away', new Date(2026, 11, 18, 12, 0), 'Dec 18'],
  ])('shows %s as the plain date', (_name, date, label) => {
    expect(formatNextStepDate(date)).toBe(label);
  });
});

describe.each([
  { zone: 'UTC', offsetMinutes: 0 },
  { zone: 'America/Los_Angeles', offsetMinutes: 480 },
  { zone: 'Pacific/Auckland', offsetMinutes: -780 },
])('in the $zone time zone', ({ zone, offsetMinutes }) => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const cases: Record<string, ZoneCase[]> = {
    // Each pair has a different UTC date than local date.
    UTC: [['2026-11-10T23:30:00Z', '2026-11-11T00:30:00Z', 'soon', 'Tomorrow']],
    'America/Los_Angeles': [
      [
        '2026-11-10T23:30:00-08:00',
        '2026-11-11T00:30:00-08:00',
        'soon',
        'Tomorrow',
      ],
      [
        '2026-11-10T23:30:00-08:00',
        '2026-11-10T08:00:00-08:00',
        'soon',
        'Today',
      ],
      // DST ends on 2026-11-01: the day has 25 hours.
      [
        '2026-11-01T00:30:00-07:00',
        '2026-11-02T00:30:00-08:00',
        'soon',
        'Tomorrow',
      ],
      [
        '2026-11-01T23:30:00-08:00',
        '2026-11-02T00:00:00-08:00',
        'soon',
        'Tomorrow',
      ],
      [
        '2026-11-01T00:30:00-07:00',
        '2026-11-04T00:00:00-08:00',
        'later',
        'Wed, Nov 4',
      ],
    ],
    'Pacific/Auckland': [
      [
        '2026-11-10T00:30:00+13:00',
        '2026-11-09T23:30:00+13:00',
        'overdue',
        'Overdue · Nov 9',
      ],
    ],
  };

  it('runs in the requested zone', () => {
    vi.stubEnv('TZ', zone);
    expect(new Date('2026-11-10T12:00:00Z').getTimezoneOffset()).toBe(
      offsetMinutes,
    );
  });

  it.each(cases[zone] ?? [])(
    'now %s, step %s -> %s / %s',
    (now, step, tone, label) => {
      vi.stubEnv('TZ', zone);
      expect(getNextStepTone(new Date(step), new Date(now))).toBe(tone);
      expect(formatNextStepLabel(new Date(step), new Date(now))).toBe(label);
    },
  );
});
