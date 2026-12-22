import { describe, expect, it } from 'vitest';
import { notesCounterText } from './notes-counter';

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
