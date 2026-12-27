import type { SearchScope } from './search-scope';

/** The visible text of a search with no result, for the scope the user picked. */
export interface NoResultsCopy {
  title: string;
  hint: string;
}

/**
 * The no-results text for a search of `query` in `scope`. The title names the kind of result the
 * scope searched, and the hint suggests only the fields that scope matches, so "All" keeps its
 * wording and the other scopes do not suggest a field they do not search.
 */
export function describeNoResults(
  scope: SearchScope,
  query: string,
): NoResultsCopy {
  switch (scope) {
    case 'applications':
      return {
        title: `No applications match “${query}”`,
        hint: 'Try a company or a role.',
      };
    case 'contacts':
      return {
        title: `No contacts match “${query}”`,
        hint: 'Try a contact’s name, company or email.',
      };
    case 'all':
      return {
        title: `No results for “${query}”`,
        hint: 'Try a company, a role or a contact’s name.',
      };
  }
}
