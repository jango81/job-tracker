import { ExtractionQuotaWindow } from './extraction-quota-window.js';

describe('ExtractionQuotaWindow', () => {
  const window = new ExtractionQuotaWindow();

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('current', () => {
    it('returns the UTC day that is still running one millisecond before midnight', () => {
      vi.setSystemTime(new Date('2026-12-28T23:59:59.999Z'));

      expect(window.current().day).toBe('2026-12-28');
    });

    it('returns the next UTC day at the exact midnight', () => {
      vi.setSystemTime(new Date('2026-12-29T00:00:00.000Z'));

      expect(window.current()).toEqual({
        day: '2026-12-29',
        resetsAt: '2026-12-30T00:00:00Z',
        expiresAtUnix: 1798592400,
      });
    });
  });

  describe('forDay', () => {
    it('resets at the next midnight UTC, written without milliseconds', () => {
      expect(window.forDay('2026-12-28').resetsAt).toBe('2026-12-29T00:00:00Z');
    });

    it('keeps the day keys until one hour after the reset', () => {
      expect(window.forDay('2026-12-28').expiresAtUnix).toBe(1798506000);
    });
  });

  describe('secondsUntil', () => {
    it('counts the seconds from now to the given reset time', () => {
      vi.setSystemTime(new Date('2026-12-28T12:00:00.000Z'));

      expect(window.secondsUntil('2026-12-29T00:00:00Z')).toBe(43200);
    });

    it('gives 1 when the given reset time has already passed', () => {
      vi.setSystemTime(new Date('2026-12-29T00:00:01.000Z'));

      expect(window.secondsUntil('2026-12-29T00:00:00Z')).toBe(1);
    });
  });

  describe('secondsUntil for a day', () => {
    it('returns the whole seconds left at noon UTC', () => {
      vi.setSystemTime(new Date('2026-12-28T12:00:00.000Z'));

      expect(window.secondsUntil(window.current().resetsAt)).toBe(43200);
    });

    it('returns 1 when midnight passed after the window was taken, never a negative wait', () => {
      vi.setSystemTime(new Date('2026-12-28T23:59:59.999Z'));
      const day = window.current();
      vi.setSystemTime(new Date('2026-12-29T00:00:01.000Z'));

      expect(window.secondsUntil(day.resetsAt)).toBe(1);
    });

    it('rounds up to 1 one millisecond before the reset', () => {
      vi.setSystemTime(new Date('2026-12-28T23:59:59.999Z'));

      expect(window.secondsUntil(window.current().resetsAt)).toBe(1);
    });
  });
});
