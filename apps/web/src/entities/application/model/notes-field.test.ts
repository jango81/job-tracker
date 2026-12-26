import { describe, expect, it } from 'vitest';
import {
  countNotesCharacters,
  notesCounterText,
  notesSchema,
} from './notes-field';

const HIDDEN_MESSAGE =
  'This text has hidden characters that cannot be saved. Remove them or type it again.';

describe('notesSchema', () => {
  it('accepts notes of exactly 10000 characters', () => {
    expect(notesSchema.safeParse('a'.repeat(10_000)).success).toBe(true);
  });

  it('rejects notes one character over the limit', () => {
    const result = notesSchema.safeParse('a'.repeat(10_001));

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      'Notes must be at most 10000 characters.',
    );
  });

  it('counts an emoji as one character against the limit', () => {
    expect(notesSchema.safeParse('\u{1F600}'.repeat(10_000)).success).toBe(
      true,
    );
    expect(notesSchema.safeParse('\u{1F600}'.repeat(10_001)).success).toBe(
      false,
    );
  });

  it('allows tabs and line breaks, and keeps them as typed', () => {
    const text = 'Call back\tat 10:00\r\nBring the portfolio\n';

    const result = notesSchema.safeParse(text);

    expect(result.success).toBe(true);
    expect(result.data).toBe(text);
  });

  it('refuses a bidirectional control character with the hidden characters message', () => {
    const result = notesSchema.safeParse('Interview \u202E at noon');

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(HIDDEN_MESSAGE);
  });
});

describe('countNotesCharacters', () => {
  it('counts code points, so an emoji is one character', () => {
    expect(countNotesCharacters('\u{1F600}')).toBe(1);
    expect(countNotesCharacters('a\u{1F600}b')).toBe(3);
  });
});

describe('notesCounterText', () => {
  it('shows the full allowance for empty notes', () => {
    expect(notesCounterText('')).toBe('10000 characters left');
  });

  it('uses the singular for one character left', () => {
    expect(notesCounterText('a'.repeat(9_999))).toBe('1 character left');
  });

  it('shows zero left at exactly the limit', () => {
    expect(notesCounterText('a'.repeat(10_000))).toBe('0 characters left');
  });

  it('uses the singular for one character over the limit', () => {
    expect(notesCounterText('a'.repeat(10_001))).toBe(
      '1 character over the limit',
    );
  });

  it('counts the characters over the limit', () => {
    expect(notesCounterText('a'.repeat(10_012))).toBe(
      '12 characters over the limit',
    );
  });

  it('counts an emoji as one character, as the schema and the API do', () => {
    expect(notesCounterText('\u{1F600}'.repeat(9_999))).toBe(
      '1 character left',
    );
    expect(notesCounterText('\u{1F600}'.repeat(10_001))).toBe(
      '1 character over the limit',
    );
  });

  it('counts spaces and line breaks, because the notes are not trimmed', () => {
    expect(notesCounterText('  \n')).toBe('9997 characters left');
  });
});
