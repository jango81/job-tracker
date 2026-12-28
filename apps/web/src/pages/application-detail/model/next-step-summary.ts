import { fromDateTimeInputs } from '@/shared/lib';

/**
 * The instant that the dialog's date and time inputs describe, or `null` while they do not describe one:
 * a date that is not complete, or a time that the local clock skips when the clocks change. An empty
 * time is the whole day (local midnight).
 */
export function chosenNextStepAt(date: string, time: string): Date | null {
  const at = fromDateTimeInputs(date, time);
  if (at === null || time === '') return at;
  // A skipped time moves forward to another hour or minute, so a time that reads back differently does not exist.
  const hours = Number(time.slice(0, 2));
  const minutes = Number(time.slice(3, 5));
  return at.getHours() === hours && at.getMinutes() === minutes ? at : null;
}
