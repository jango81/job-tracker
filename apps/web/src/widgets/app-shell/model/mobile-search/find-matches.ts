import {
  type ApplicationStatus,
  type Board,
  type BoardCard,
  matchesApplicationQuery,
} from '@/entities/application';
import { type QuickFilter, matchesQuickFilter } from './quick-filters';

export interface ApplicationMatch {
  status: ApplicationStatus;
  card: BoardCard;
}

export interface SearchCriteria {
  /** The search text as typed; blank text matches every application. */
  query: string;
  /** The quick filter in the field, if any. */
  quick: QuickFilter | null;
}

/** Whether the field narrows the applications at all: text other than spaces, or a quick filter. */
export function isSearchActive({ query, quick }: SearchCriteria): boolean {
  return query.trim() !== '' || quick !== null;
}

/** The applications that pass the quick filter and the search text, in board order. */
export function findApplicationMatches(
  board: Board,
  criteria: SearchCriteria,
  now: Date,
): ApplicationMatch[] {
  const matches: ApplicationMatch[] = [];
  for (const column of board.columns) {
    for (const card of column.cards) {
      if (
        criteria.quick !== null &&
        !matchesQuickFilter(card, column.status, criteria.quick, now)
      ) {
        continue;
      }
      if (!matchesApplicationQuery(card, criteria.query)) continue;
      matches.push({ status: column.status, card });
    }
  }
  return matches;
}

/** The text announced after a search changes the results. */
export function describeSearchResult(count: number): string {
  if (count === 0) return 'No applications match';
  return count === 1 ? '1 application found' : `${count} applications found`;
}
