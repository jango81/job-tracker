import type { BoardCard } from '../api/board.schema';

/**
 * A text folded for matching, and for each unit of the folded text the span of the source it came
 * from. A code point can fold to a different number of units ("İ" becomes "i" and a combining dot),
 * so offsets in the folded text cannot be used on the original text directly.
 */
interface FoldedText {
  folded: string;
  /** For each unit of `folded`, the offset where its source code point starts. */
  starts: number[];
  /** For each unit of `folded`, the offset where its source code point ends. */
  ends: number[];
}

/**
 * Folds one code point for matching: lowercased, and the Greek final sigma written as the medial
 * one. The lowercase of a whole word depends on its context (the final sigma), so a code point is
 * folded on its own; the two sigmas then match each other.
 */
function foldCodePoint(character: string): string {
  return character.toLowerCase().replace(/ς/g, 'σ');
}

function foldWithSpans(text: string): FoldedText {
  let folded = '';
  const starts: number[] = [];
  const ends: number[] = [];
  let start = 0;
  for (const character of text) {
    const end = start + character.length;
    const lower = foldCodePoint(character);
    folded += lower;
    for (let unit = 0; unit < lower.length; unit += 1) {
      starts.push(start);
      ends.push(end);
    }
    start = end;
  }
  return { folded, starts, ends };
}

/**
 * The ranges of `text` that match `query`, as [start, end) offsets into `text`. The query is
 * trimmed and compared case-insensitively as a substring. Every match that does not overlap another
 * one is returned, in order. This is the one matching rule of the app: the board filter, the mobile
 * search and the marks in its results all use it.
 */
export function findMatchRanges(
  text: string,
  query: string,
): Array<[number, number]> {
  const needle = foldWithSpans(query.trim()).folded;
  if (needle === '') return [];
  const { folded, starts, ends } = foldWithSpans(text);
  const ranges: Array<[number, number]> = [];
  let at = folded.indexOf(needle);
  while (at !== -1) {
    const first = starts[at];
    const last = ends[at + needle.length - 1];
    // A match is never empty, so both lookups exist; the guard only narrows the type.
    if (first !== undefined && last !== undefined) {
      ranges.push([first, last]);
    }
    at = folded.indexOf(needle, at + needle.length);
  }
  return ranges;
}

/**
 * Whether an application matches the search text. The text is trimmed and matched as a
 * case-insensitive substring of "company role". Blank text matches every application.
 */
export function matchesApplicationQuery(
  card: BoardCard,
  query: string,
): boolean {
  if (query.trim() === '') return true;
  return findMatchRanges(`${card.company} ${card.role}`, query).length > 0;
}
