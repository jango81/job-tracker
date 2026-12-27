/** Which kind of result the layer lists: both, the applications only, or the contacts only. */
export type SearchScope = 'all' | 'applications' | 'contacts';

export const SEARCH_SCOPES: readonly SearchScope[] = [
  'all',
  'applications',
  'contacts',
];

export const SEARCH_SCOPE_LABELS: Readonly<Record<SearchScope, string>> = {
  all: 'All',
  applications: 'Applications',
  contacts: 'Contacts',
};

/** The number behind each scope; `undefined` means no number is shown (the search is idle, or a part has not loaded). */
export type SearchScopeCounts = Record<SearchScope, number | undefined>;

/**
 * The counts of the scope switch. "All" is the sum of the two parts, and it is left without a
 * number while either part is unknown, so it never counts only half of the results.
 */
export function countSearchScopes(counts: {
  applications?: number;
  contacts?: number;
}): SearchScopeCounts {
  const { applications, contacts } = counts;
  return {
    all:
      applications !== undefined && contacts !== undefined
        ? applications + contacts
        : undefined,
    applications,
    contacts,
  };
}
