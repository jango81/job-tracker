/** The value of a date input and of a time input: `YYYY-MM-DD` and `HH:mm`. */
export interface DateTimeInputs {
  date: string;
  /** `''` means no time: the whole day, which is stored as local midnight. */
  time: string;
}

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^(\d{2}):(\d{2})$/;

function pad(value: number, length: number): string {
  return String(value).padStart(length, '0');
}

/**
 * The values of a date input and a time input for a date, in the local time zone. Local midnight
 * gives an empty time: the API has no "has time" flag, so "no time" is stored as local midnight.
 */
export function toDateTimeInputs(date: Date): DateTimeInputs {
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const isMidnight =
    hours === 0 &&
    minutes === 0 &&
    date.getSeconds() === 0 &&
    date.getMilliseconds() === 0;

  return {
    date: `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`,
    time: isMidnight ? '' : `${pad(hours, 2)}:${pad(minutes, 2)}`,
  };
}

/**
 * The instant of a date and an optional time, built from local parts, or `null` when there is no
 * date. An empty time is local midnight. Returns `null` for a malformed or impossible date (such
 * as February 31) or time, so a caller never gets a rolled-over date.
 */
export function fromDateTimeInputs(date: string, time: string): Date | null {
  const dateParts = DATE_PATTERN.exec(date);
  if (!dateParts) return null;

  let hours = 0;
  let minutes = 0;
  if (time !== '') {
    const timeParts = TIME_PATTERN.exec(time);
    if (!timeParts) return null;
    hours = Number(timeParts[1]);
    minutes = Number(timeParts[2]);
    if (hours > 23 || minutes > 59) return null;
  }

  const year = Number(dateParts[1]);
  const month = Number(dateParts[2]);
  const day = Number(dateParts[3]);
  const result = new Date(year, month - 1, day, hours, minutes);

  // The constructor rolls an impossible day over to the next month; reject it instead.
  if (
    result.getFullYear() !== year ||
    result.getMonth() !== month - 1 ||
    result.getDate() !== day
  ) {
    return null;
  }
  return result;
}
