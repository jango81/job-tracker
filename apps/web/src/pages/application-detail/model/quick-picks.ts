import { toDateTimeInputs } from '@/shared/lib';

export type QuickPickId = 'tomorrow' | 'friday' | 'monday';

export interface QuickPick {
  id: QuickPickId;
  /** "Tomorrow", the weekday and date, such as "Fri, Nov 13", or "Next Mon, Nov 16" for a Monday. */
  label: string;
  /** The local calendar day as the date input holds it: `YYYY-MM-DD`. */
  date: string;
}

/** The local calendar day `days` after `day`, at local midnight. */
function addDays(day: Date, days: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + days);
}

/** The first day strictly after `today` that falls on `weekday` (0 is Sunday). */
function nextWeekday(today: Date, weekday: number): Date {
  let day = addDays(today, 1);
  while (day.getDay() !== weekday) day = addDays(day, 1);
  return day;
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function weekdayLabel(day: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(day);
}

/**
 * The quick picks of the reschedule dialog, from `now` in the local time zone: Tomorrow, the next Friday
 * and the next Monday, each the first such day strictly after today. A pick that falls on the same day
 * as an earlier one is left out, so the list never shows two buttons for one day.
 */
export function quickPicks(now: Date): QuickPick[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = addDays(today, 1);
  const picks: QuickPick[] = [
    {
      id: 'tomorrow',
      label: 'Tomorrow',
      date: toDateTimeInputs(tomorrow).date,
    },
  ];
  const candidates: {
    id: Exclude<QuickPickId, 'tomorrow'>;
    day: Date;
    prefix: string;
  }[] = [
    { id: 'friday', day: nextWeekday(today, 5), prefix: '' },
    { id: 'monday', day: nextWeekday(today, 1), prefix: 'Next ' },
  ];
  for (const { id, day, prefix } of candidates) {
    if (sameDay(day, tomorrow)) continue;
    picks.push({
      id,
      label: `${prefix}${weekdayLabel(day)}`,
      date: toDateTimeInputs(day).date,
    });
  }
  return picks;
}
