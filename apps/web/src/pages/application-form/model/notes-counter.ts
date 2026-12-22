import { APPLICATION_LIMITS } from '@/entities/application';

/**
 * The text under the Notes field: how many characters are left, or how many are over the limit.
 * Characters are code points, as in the schema and the API, so an emoji counts as one. The text is
 * not trimmed, because the notes are sent as typed.
 */
export function notesCounterText(notes: string): string {
  const remaining = APPLICATION_LIMITS.notesMax - [...notes].length;

  if (remaining < 0) {
    const over = -remaining;
    return `${over} ${plural(over)} over the limit`;
  }
  return `${remaining} ${plural(remaining)} left`;
}

function plural(count: number): string {
  return count === 1 ? 'character' : 'characters';
}
