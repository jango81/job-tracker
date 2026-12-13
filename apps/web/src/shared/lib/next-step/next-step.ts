export type NextStepTone = 'overdue' | 'soon' | 'later' | 'none';

const SOON_MAX_DAYS = 2;
const WEEKDAY_MAX_DAYS = 6;

/**
 * Whole calendar days from `now` to `date` in the local time zone. Built from
 * the local year, month and day, so a 23- or 25-hour day (DST) still counts as one.
 */
function calendarDaysUntil(date: Date, now: Date): number {
  const MS_PER_DAY = 86_400_000;
  const target = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return (target - today) / MS_PER_DAY;
}

/** Overdue before today, soon from today to +2 days, later after that. */
export function getNextStepTone(
  nextStepAt: Date | null,
  now: Date,
): NextStepTone {
  if (nextStepAt === null) return 'none';
  const days = calendarDaysUntil(nextStepAt, now);
  if (days < 0) return 'overdue';
  return days <= SOON_MAX_DAYS ? 'soon' : 'later';
}

// Created per call: the default time zone can change at runtime (and in tests).
function formatDate(date: Date, withWeekday: boolean): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: withWeekday ? 'short' : undefined,
    month: 'short',
    day: 'numeric',
  }).format(date);
}

/** The plain date of a next step, such as "Nov 6", with no relative wording. */
export function formatNextStepDate(date: Date): string {
  return formatDate(date, false);
}

export function formatNextStepLabel(
  nextStepAt: Date | null,
  now: Date,
): string {
  if (nextStepAt === null) return 'No next step';
  const days = calendarDaysUntil(nextStepAt, now);
  if (days < 0) return `Overdue · ${formatDate(nextStepAt, false)}`;
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return formatDate(nextStepAt, days <= WEEKDAY_MAX_DAYS);
}
