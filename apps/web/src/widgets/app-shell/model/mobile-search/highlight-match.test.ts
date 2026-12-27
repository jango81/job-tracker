import { describe, expect, it } from 'vitest';
import { findMatchRanges } from '@/entities/application';
import {
  highlightApplication,
  highlightFields,
  type TextSegment,
} from './highlight-match';

/** The text of the marked runs, in order. */
function markedText(segments: TextSegment[]): string[] {
  return segments.filter((segment) => segment.marked).map((s) => s.text);
}

describe('findMatchRanges', () => {
  it('finds a match regardless of case, with the offsets of the original text', () => {
    expect(findMatchRanges('Lumo Health', 'HEALTH')).toEqual([[5, 11]]);
  });

  it('trims the query and ignores a query that is only spaces', () => {
    expect(findMatchRanges('Lumo Health', '  lumo  ')).toEqual([[0, 4]]);
    expect(findMatchRanges('Lumo Health', '   ')).toEqual([]);
  });

  it('returns every match that does not overlap another one', () => {
    expect(findMatchRanges('Lumo Lumo', 'lumo')).toEqual([
      [0, 4],
      [5, 9],
    ]);
  });

  it('maps offsets correctly after a character whose lowercase form is longer', () => {
    // "İ" lowercases to two units ("i" and a combining dot); the match starts after it.
    expect(findMatchRanges('İstanbul Labs', 'stanbul')).toEqual([[1, 8]]);
  });

  it('matches a query with the same dotted capital I as the list does', () => {
    expect(findMatchRanges('İstanbul Labs', 'İstan')).toEqual([[0, 5]]);
  });
});

describe('highlightApplication', () => {
  it('marks the match in the company and leaves the role plain', () => {
    const text = highlightApplication(
      'Lumo Health',
      'Software Engineer',
      'lumo',
    );

    expect(text.company).toEqual([
      { text: 'Lumo', marked: true },
      { text: ' Health', marked: false },
    ]);
    expect(text.role).toEqual([{ text: 'Software Engineer', marked: false }]);
  });

  it('marks a match in the role', () => {
    const text = highlightApplication(
      'Lumo Health',
      'Software Engineer',
      'engineer',
    );

    expect(markedText(text.company)).toEqual([]);
    expect(markedText(text.role)).toEqual(['Engineer']);
  });

  it('marks a query that spans the company and the role, in both parts', () => {
    // The query matches "company role" as one string, so neither part holds the whole match.
    const text = highlightApplication(
      'Lumo Health',
      'Software Engineer',
      'health software',
    );

    expect(markedText(text.company)).toEqual(['Health']);
    expect(markedText(text.role)).toEqual(['Software']);
  });

  it('keeps every character of the text when it splits the runs', () => {
    const text = highlightApplication(
      'İstanbul Labs',
      'Data Engineer',
      'stanbul la',
    );

    expect(text.company.map((segment) => segment.text).join('')).toBe(
      'İstanbul Labs',
    );
    expect(text.role.map((segment) => segment.text).join('')).toBe(
      'Data Engineer',
    );
    expect(markedText(text.company)).toEqual(['stanbul La']);
  });

  it('marks a Greek match the way the matcher lists it, whatever the sigma of the query', () => {
    // "ΟΔΟΣ" is listed for "οδος" (final sigma), so the same run must be marked.
    const text = highlightApplication('ΟΔΟΣ', 'Engineer', 'οδος');

    expect(markedText(text.company)).toEqual(['ΟΔΟΣ']);
  });

  it('gives one plain run when nothing matches', () => {
    const text = highlightApplication(
      'Lumo Health',
      'Software Engineer',
      'zzz',
    );

    expect(text.company).toEqual([{ text: 'Lumo Health', marked: false }]);
    expect(text.role).toEqual([{ text: 'Software Engineer', marked: false }]);
  });

  it('gives no marks for a blank query', () => {
    const text = highlightApplication(
      'Lumo Health',
      'Software Engineer',
      '   ',
    );

    expect(markedText(text.company)).toEqual([]);
    expect(markedText(text.role)).toEqual([]);
  });
});

describe('highlightFields', () => {
  it('splits every field, and a match may run from one field into the next', () => {
    const [name = [], company = [], email = []] = highlightFields(
      ['Mia Laine', 'Lumo Health', ''],
      'laine lumo',
    );

    expect(markedText(name)).toEqual(['Laine']);
    expect(markedText(company)).toEqual(['Lumo']);
    expect(markedText(email)).toEqual([]);
    expect(email).toEqual([]);
  });
});
