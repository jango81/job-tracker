import {
  type ApplicationStatus,
  type Board,
  type BoardCard,
  type ContactListItem,
  matchesApplicationQuery,
  matchesContactQuery,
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

/**
 * The contacts whose name, company or email match the search text, in the order the list sends
 * them. A quick filter concerns applications only, so the caller does not ask for contacts then.
 */
export function findContactMatches(
  contacts: readonly ContactListItem[],
  query: string,
): ContactListItem[] {
  return contacts.filter((contact) => matchesContactQuery(contact, query));
}

/** The text announced for the contacts alone: "2 contacts found", "No contacts match". */
export function describeContactsFound(count: number): string {
  if (count === 0) return 'No contacts match';
  return count === 1 ? '1 contact found' : `${count} contacts found`;
}

/**
 * The text announced after a search changes the results. Without `contacts`, only applications are
 * counted. With it, the applications and the contacts shown are counted together, and zero of both
 * reads "No applications or contacts match".
 */
export function describeSearchResult(
  applications: number,
  contacts?: number,
): string {
  if (contacts === undefined) {
    if (applications === 0) return 'No applications match';
    return applications === 1
      ? '1 application found'
      : `${applications} applications found`;
  }
  if (applications + contacts === 0) {
    return 'No applications or contacts match';
  }
  const parts: string[] = [];
  if (applications > 0) {
    parts.push(
      applications === 1 ? '1 application' : `${applications} applications`,
    );
  }
  if (contacts > 0) {
    parts.push(contacts === 1 ? '1 contact' : `${contacts} contacts`);
  }
  return `${parts.join(' and ')} found`;
}
