import { z } from 'zod';
import { APPLICATION_LIMITS } from '../config/application-limits';
import { MULTI_LINE_TEXT_PATTERN } from '../config/text-patterns';
import { rejectHiddenCharacters } from './hidden-characters';

/**
 * The notes rule: at most the API limit, and no hidden characters other than tab and line breaks.
 * The length counts code points, as the API does, so an emoji counts as one. The value is not
 * trimmed, because the notes are sent as typed.
 */
export const notesSchema = z
  .string()
  .max(
    APPLICATION_LIMITS.notesMax,
    `Notes must be at most ${APPLICATION_LIMITS.notesMax} characters.`,
  )
  .superRefine(rejectHiddenCharacters(MULTI_LINE_TEXT_PATTERN));

/** The number of characters in the notes, counting code points (an emoji is one character). */
export function countNotesCharacters(notes: string): number {
  return [...notes].length;
}

/**
 * The text under the Notes field: how many characters are left, or how many are over the limit.
 * The text is not trimmed, because the notes are sent as typed.
 */
export function notesCounterText(notes: string): string {
  const remaining = APPLICATION_LIMITS.notesMax - countNotesCharacters(notes);

  if (remaining < 0) {
    const over = -remaining;
    return `${over} ${plural(over)} over the limit`;
  }
  return `${remaining} ${plural(remaining)} left`;
}

function plural(count: number): string {
  return count === 1 ? 'character' : 'characters';
}
