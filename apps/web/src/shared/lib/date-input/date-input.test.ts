import { afterEach, describe, expect, it, vi } from 'vitest';
import { fromDateTimeInputs, toDateTimeInputs } from './date-input';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('toDateTimeInputs', () => {
  it('gives the date and the time of a local instant', () => {
    expect(toDateTimeInputs(new Date(2026, 10, 11, 14, 30))).toEqual({
      date: '2026-11-11',
      time: '14:30',
    });
  });

  it('gives an empty time at local midnight, which means the whole day', () => {
    expect(toDateTimeInputs(new Date(2026, 10, 11, 0, 0))).toEqual({
      date: '2026-11-11',
      time: '',
    });
  });

  it('keeps the time when it is one minute after midnight', () => {
    expect(toDateTimeInputs(new Date(2026, 10, 11, 0, 1))).toEqual({
      date: '2026-11-11',
      time: '00:01',
    });
  });

  it('pads single digit months, days and hours', () => {
    expect(toDateTimeInputs(new Date(2026, 0, 5, 9, 5))).toEqual({
      date: '2026-01-05',
      time: '09:05',
    });
  });

  it('uses the local calendar day, not the UTC day', () => {
    vi.stubEnv('TZ', 'Asia/Kolkata');

    // 00:30 on the 11th in Kolkata (UTC+5:30) is 19:00 UTC on the 10th.
    const instant = new Date(2026, 10, 11, 0, 30);

    expect(instant.getUTCDate()).toBe(10);
    expect(toDateTimeInputs(instant)).toEqual({
      date: '2026-11-11',
      time: '00:30',
    });
  });
});

describe('fromDateTimeInputs', () => {
  it('gives the local instant of a date and a time', () => {
    expect(fromDateTimeInputs('2026-11-11', '14:30')).toEqual(
      new Date(2026, 10, 11, 14, 30),
    );
  });

  it('gives local midnight when the time is empty', () => {
    expect(fromDateTimeInputs('2026-11-11', '')).toEqual(
      new Date(2026, 10, 11, 0, 0),
    );
  });

  it('gives null when there is no date', () => {
    expect(fromDateTimeInputs('', '')).toBeNull();
    expect(fromDateTimeInputs('', '14:30')).toBeNull();
  });

  it.each([
    { where: 'a date with no separators', date: '20261111' },
    { where: 'a date with a time part', date: '2026-11-11T10:00' },
    { where: 'a day that does not exist', date: '2026-02-31' },
    { where: 'a month that does not exist', date: '2026-13-01' },
  ])('gives null for $where', ({ date }) => {
    expect(fromDateTimeInputs(date, '')).toBeNull();
  });

  it.each([
    { where: 'an hour past 23', time: '24:00' },
    { where: 'a minute past 59', time: '10:60' },
    { where: 'a time with seconds', time: '10:30:00' },
    { where: 'a time without minutes', time: '10' },
  ])('gives null for $where', ({ time }) => {
    expect(fromDateTimeInputs('2026-11-11', time)).toBeNull();
  });

  it('accepts the leap day of a leap year', () => {
    expect(fromDateTimeInputs('2028-02-29', '')).toEqual(new Date(2028, 1, 29));
  });
});

describe('date-input round trip', () => {
  it.each([
    { zone: 'UTC' },
    { zone: 'America/New_York' },
    { zone: 'Asia/Kolkata' },
    { zone: 'Australia/Lord_Howe' },
  ])('gives the same instant back in $zone', ({ zone }) => {
    vi.stubEnv('TZ', zone);

    for (const instant of [
      new Date(2026, 10, 11, 14, 30),
      new Date(2026, 10, 11, 0, 0),
      new Date(2026, 2, 29, 9, 5),
    ]) {
      const { date, time } = toDateTimeInputs(instant);
      expect(fromDateTimeInputs(date, time)).toEqual(instant);
    }
  });

  it('keeps a midnight instant as the whole day in a non-UTC zone', () => {
    vi.stubEnv('TZ', 'Asia/Kolkata');

    const instant = new Date(2026, 10, 11, 0, 0);
    const { date, time } = toDateTimeInputs(instant);

    expect(time).toBe('');
    expect(fromDateTimeInputs(date, time)).toEqual(instant);
  });
});
