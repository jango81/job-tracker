import { afterEach, describe, expect, it, vi } from 'vitest';
import { chosenNextStepAt } from './next-step-summary';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('chosenNextStepAt', () => {
  it('gives the local instant of a date and a time', () => {
    expect(chosenNextStepAt('2026-11-13', '10:00')).toStrictEqual(
      new Date(2026, 10, 13, 10, 0),
    );
  });

  it('gives local midnight for a date without a time', () => {
    expect(chosenNextStepAt('2026-11-13', '')).toStrictEqual(
      new Date(2026, 10, 13),
    );
  });

  it('gives null while the date is empty or half-typed', () => {
    expect(chosenNextStepAt('', '10:00')).toBeNull();
    expect(chosenNextStepAt('2026-11-1', '10:00')).toBeNull();
  });

  it('gives null for a time that is not a time of day', () => {
    // A half-typed native time never reaches this function: the dialog reads it as incomplete
    // (readNativeInputValue) and shows no summary.
    expect(chosenNextStepAt('2026-11-13', '25:00')).toBeNull();
  });

  it('gives null for a time that the clocks skip on that date', () => {
    // In America/Nuuk the clocks skip from 23:00 to midnight on 2027-03-27, so 23:30 does not exist.
    vi.stubEnv('TZ', 'America/Nuuk');

    expect(chosenNextStepAt('2027-03-27', '23:30')).toBeNull();
    expect(chosenNextStepAt('2027-03-27', '12:00')).toStrictEqual(
      new Date(2027, 2, 27, 12, 0),
    );
  });

  it('gives null for a time that the clocks skip within the same day', () => {
    // In America/New_York the clocks jump from 02:00 to 03:00 on 2027-03-14, so 02:30 does not exist.
    // The shift stays on the same date, so only the read-back check catches it.
    vi.stubEnv('TZ', 'America/New_York');

    expect(chosenNextStepAt('2027-03-14', '02:30')).toBeNull();
    expect(chosenNextStepAt('2027-03-14', '03:30')).toStrictEqual(
      new Date(2027, 2, 14, 3, 30),
    );
  });
});
