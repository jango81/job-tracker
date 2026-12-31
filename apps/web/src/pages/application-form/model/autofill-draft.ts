/**
 * Putting an autofill result into the form, and taking it out again. A field is either the user's
 * (never overwritten) or still tagged as filled by autofill (replaced by a new result).
 */

import { LOGO_ADDED_TEXT, NOTES_SHORTENED_TEXT } from './autofill-copy';

export const AUTOFILL_FIELDS = ['company', 'role', 'notes'] as const;
export type AutofillField = (typeof AUTOFILL_FIELDS)[number];

/** What autofill says about one field. */
export interface FieldMark {
  /** The value came from the page and the user has not edited it. */
  tagged?: boolean;
  /** The last result emptied it: the page had no value in place of an autofilled one. */
  cleared?: boolean;
  /** The page had no value for it. */
  missing?: boolean;
  /** The page's value, offered because the user's text differs. */
  suggestion?: string;
  /** The offered Notes were shortened by the API: taking them shows the notice sentence again. */
  shortened?: boolean;
}

export type FieldMarks = Record<AutofillField, FieldMark>;
export type FieldValues = Record<AutofillField, string>;
export type AutofillDraft = Record<AutofillField, string | null> & {
  notesShortened: boolean;
  logoKey: string | null;
};

/** The mark of an offered Notes text; `shortened` is kept only when it is true. */
export function offeredNotesMark(
  suggestion: string,
  shortened: boolean,
): FieldMark {
  return shortened ? { suggestion, shortened: true } : { suggestion };
}

/** Adds the sentence about shortened notes to a notice, once. */
export function withNotesShortened(notice: string): string {
  return notice.includes(NOTES_SHORTENED_TEXT)
    ? notice
    : `${notice} ${NOTES_SHORTENED_TEXT}`;
}

export const NO_MARKS: FieldMarks = { company: {}, role: {}, notes: {} };

/** The fields and the logo before a result arrived, for Undo. */
export interface AutofillSnapshot {
  values: FieldValues;
  marks: FieldMarks;
  logoKey: string | null;
}

export interface AppliedDraft {
  /** Only the fields whose value changes. */
  changes: Partial<FieldValues>;
  marks: FieldMarks;
  /** The logo of the result, which always replaces the current one. */
  logoKey: string | null;
  /** The notice above the fields, also announced to screen readers. */
  notice: string;
}

export function applyDraft(
  values: FieldValues,
  marks: FieldMarks,
  draft: AutofillDraft,
  logoKey: string | null,
): AppliedDraft {
  const changes: Partial<FieldValues> = {};
  const next: FieldMarks = { company: {}, role: {}, notes: {} };
  const filled: AutofillField[] = [];
  const missing: AutofillField[] = [];
  const conflicts: AutofillField[] = [];

  for (const field of AUTOFILL_FIELDS) {
    const value = values[field];
    const found = draft[field]?.trim() ? draft[field] : null;
    const usersText = value.trim() !== '' && !marks[field].tagged;

    if (found === null) {
      if (usersText) continue;
      if (value !== '') changes[field] = '';
      // Only Company and Role are marked "Not found".
      next[field] = {
        missing: field !== 'notes',
        ...(value !== '' && { cleared: true }),
      };
      missing.push(field);
    } else if (!usersText) {
      changes[field] = found;
      next[field] = { tagged: true };
      filled.push(field);
    } else if (value.trim().toLowerCase() !== found.trim().toLowerCase()) {
      next[field] =
        field === 'notes'
          ? offeredNotesMark(found, draft.notesShortened)
          : { suggestion: found };
      conflicts.push(field);
    }
  }

  const logoAdded = draft.logoKey !== null && draft.logoKey !== logoKey;
  const text = noticeText(filled, missing, conflicts, logoAdded);
  return {
    changes,
    marks: next,
    logoKey: draft.logoKey,
    notice: draft.notesShortened ? withNotesShortened(text) : text,
  };
}

/**
 * Restores the fields that still have the "From link" tag, and those the last result cleared that
 * the user has not edited. Everything else stays as it is. The logo goes back to the snapshot's.
 */
export function undoDraft(
  marks: FieldMarks,
  snapshot: AutofillSnapshot,
): {
  changes: Partial<FieldValues>;
  marks: FieldMarks;
  logoKey: string | null;
} {
  const changes: Partial<FieldValues> = {};
  const next: FieldMarks = { company: {}, role: {}, notes: {} };
  for (const field of AUTOFILL_FIELDS) {
    if (marks[field].tagged || marks[field].cleared) {
      changes[field] = snapshot.values[field];
      next[field] = snapshot.marks[field];
    }
  }
  return { changes, marks: next, logoKey: snapshot.logoKey };
}

export function noticeText(
  filled: AutofillField[],
  missing: AutofillField[],
  conflicts: AutofillField[],
  logoAdded = false,
): string {
  const sentences: string[] = [];
  if (filled.length) {
    sentences.push(
      `Filled in ${list(filled)} from the job ad. Check ${isPlural(filled) ? 'them' : 'it'} before you save.`,
    );
  } else if (!logoAdded) {
    sentences.push('Nothing new to fill in.');
  }
  if (logoAdded) sentences.push(LOGO_ADDED_TEXT);
  if (missing.length) {
    const names = list(missing);
    sentences.push(
      `${names.charAt(0).toUpperCase()}${names.slice(1)} ${isPlural(missing) ? 'weren’t' : 'wasn’t'} on the page.`,
    );
  }
  if (conflicts.length) {
    sentences.push(
      `Your ${list(conflicts)} ${isPlural(conflicts) ? 'differ' : 'differs'} from the page. Choose which to keep.`,
    );
  }
  return sentences.join(' ');
}

/** "notes" is a plural word on its own. */
function isPlural(fields: AutofillField[]): boolean {
  return fields.length > 1 || fields[0] === 'notes';
}

function list(fields: AutofillField[]): string {
  return fields.length === 1
    ? fields.join('')
    : `${fields.slice(0, -1).join(', ')} and ${fields.at(-1)}`;
}
