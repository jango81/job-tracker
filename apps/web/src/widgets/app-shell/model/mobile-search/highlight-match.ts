/** A run of text. A marked run is the part that matches the search and is drawn as a `mark`. */
export interface TextSegment {
  text: string;
  marked: boolean;
}

interface FoldedText {
  /** The lowercased text, built one code point at a time. */
  folded: string;
  /** For each unit of `folded`, the offset where its source code point starts. */
  starts: number[];
  /** For each unit of `folded`, the offset where its source code point ends. */
  ends: number[];
}

/**
 * Lowercases a text one code point at a time, and keeps for each unit of the result the span of the
 * source it came from. A code point can lower to a different number of units ("İ" becomes "i" and
 * a combining dot), so offsets in the lowercased text cannot be used on the original directly.
 */
function foldWithSpans(text: string): FoldedText {
  let folded = '';
  const starts: number[] = [];
  const ends: number[] = [];
  let start = 0;
  for (const character of text) {
    const end = start + character.length;
    const lower = character.toLowerCase();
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
 * The ranges of `text` that match `query`, as [start, end) offsets into `text`. The matching is the
 * one of `matchesApplicationQuery`: the query is trimmed and compared case-insensitively as a
 * substring. Every match that does not overlap another one is returned, in order.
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
 * The company and the role of an application, split into the runs to draw. The query is matched
 * against "company role", so a match may cover the end of the company and the start of the role.
 * A part with no match in it is one plain run.
 */
export function highlightApplication(
  company: string,
  role: string,
  query: string,
): { company: TextSegment[]; role: TextSegment[] } {
  const ranges = findMatchRanges(`${company} ${role}`, query);
  return {
    company: toSegments(company, ranges, 0),
    role: toSegments(role, ranges, company.length + 1),
  };
}

/** Cuts `text`, which starts at `offset` in the combined text, at the ranges that overlap it. */
function toSegments(
  text: string,
  ranges: ReadonlyArray<readonly [number, number]>,
  offset: number,
): TextSegment[] {
  const clamp = (value: number) => Math.min(Math.max(value, 0), text.length);
  const segments: TextSegment[] = [];
  let position = 0;
  for (const [start, end] of ranges) {
    const from = clamp(start - offset);
    const to = clamp(end - offset);
    if (to <= from) continue;
    if (from > position) {
      segments.push({ text: text.slice(position, from), marked: false });
    }
    segments.push({ text: text.slice(from, to), marked: true });
    position = to;
  }
  if (position < text.length) {
    segments.push({ text: text.slice(position), marked: false });
  }
  return segments;
}
