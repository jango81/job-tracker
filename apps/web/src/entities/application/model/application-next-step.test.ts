import { describe, expect, it } from 'vitest';

import { getApplicationNextStep } from './application-next-step';

// Tuesday, 15:00 local time.
const NOW = new Date(2026, 10, 10, 15, 0);

describe('getApplicationNextStep', () => {
  it.each([
    [
      'a rejected application with a past date',
      new Date(2026, 10, 6, 12, 0),
      { tone: 'later', label: 'Nov 6' },
    ],
    [
      'a rejected application due today',
      new Date(2026, 10, 10, 12, 0),
      { tone: 'later', label: 'Nov 10' },
    ],
    [
      'a rejected application with a future date',
      new Date(2026, 10, 13, 12, 0),
      { tone: 'later', label: 'Nov 13' },
    ],
  ] as const)(
    'shows %s as a neutral plain date',
    (_name, nextStepAt, expected) => {
      expect(getApplicationNextStep('rejected', nextStepAt, NOW)).toStrictEqual(
        expected,
      );
    },
  );

  it('shows no next step for a rejected application without a date', () => {
    expect(getApplicationNextStep('rejected', null, NOW)).toStrictEqual({
      tone: 'none',
      label: 'No next step',
    });
  });

  it('marks an overdue offer as overdue', () => {
    expect(
      getApplicationNextStep('offer', new Date(2026, 10, 8, 12, 0), NOW),
    ).toStrictEqual({ tone: 'overdue', label: 'Overdue · Nov 8' });
  });

  it.each([
    ['wishlist'],
    ['applied'],
    ['screening'],
    ['interview'],
    ['offer'],
  ] as const)('counts an overdue %s application as overdue', (status) => {
    expect(
      getApplicationNextStep(status, new Date(2026, 10, 9, 23, 59), NOW).tone,
    ).toBe('overdue');
  });

  it('uses the normal rules for a non-rejected application due soon', () => {
    expect(
      getApplicationNextStep('interview', new Date(2026, 10, 11, 9, 0), NOW),
    ).toStrictEqual({ tone: 'soon', label: 'Tomorrow' });
  });
});
