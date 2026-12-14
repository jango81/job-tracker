import { findMatchRanges } from '@/entities/application';

/** A run of text. A marked run is the part that matches the search and is drawn as a `mark`. */
export interface TextSegment {
  text: string;
  marked: boolean;
}

/**
 * The company and the role of an application, split into the runs to draw. The query is matched
 * against "company role" by the same rule as the list (`findMatchRanges`), so a match may cover the
 * end of the company and the start of the role. A part with no match in it is one plain run.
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
