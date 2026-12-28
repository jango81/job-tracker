import { toDateTimeInputs } from '../date-input/date-input';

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

/** A plain date, such as "Nov 6", with no relative wording. */
export function formatShortDate(date: Date): string {
  return formatDate(date, false);
}

/** A plain date with the year, such as "Nov 3, 2026", in the local time zone. */
export function formatDateWithYear(date: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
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

/**
 * The relative wording of the detail card's chip: "Overdue", "Today", "Tomorrow" or "In {n} days",
 * by calendar days at any distance. The board keeps its own labels (`formatNextStepLabel`).
 */
export function formatNextStepCountdown(nextStepAt: Date, now: Date): string {
  const days = calendarDaysUntil(nextStepAt, now);
  if (days < 0) return 'Overdue';
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return `In ${days} days`;
}

function formatDateTimeLine(
  nextStepAt: Date,
  now: Date,
  weekday: 'long' | 'short',
): string {
  const withYear = nextStepAt.getFullYear() !== now.getFullYear();
  const day = new Intl.DateTimeFormat('en-US', {
    weekday,
    month: 'short',
    day: 'numeric',
    year: withYear ? 'numeric' : undefined,
  }).format(nextStepAt);
  const { time } = toDateTimeInputs(nextStepAt);
  return time === '' ? day : `${day} · ${time}`;
}

/**
 * The date line of the detail card, such as "Wednesday, Nov 11 · 14:00". A time at local midnight is
 * no time, because that is how "no time" is stored. The year is added when it is not the current one.
 */
export function formatNextStepDateLine(nextStepAt: Date, now: Date): string {
  return formatDateTimeLine(nextStepAt, now, 'long');
}

/**
 * The same line with the short weekday, such as "Wed, Nov 11 · 14:00", for the dialog. The rules are
 * those of `formatNextStepDateLine`.
 */
export function formatNextStepShortLine(nextStepAt: Date, now: Date): string {
  return formatDateTimeLine(nextStepAt, now, 'short');
}

/** The month (upper case) and the day of the calendar tile of the detail card. */
export function formatNextStepTile(nextStepAt: Date): {
  month: string;
  day: string;
} {
  const month = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(
    nextStepAt,
  );
  return { month: month.toUpperCase(), day: String(nextStepAt.getDate()) };
}
