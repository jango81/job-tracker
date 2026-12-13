import { useState } from 'react';
import {
  addRecentSearch,
  clearStoredRecentSearches,
  normalizeRecentSearch,
  readRecentSearches,
  writeRecentSearches,
} from './recent-searches';

/**
 * The recent searches of one user, read from this tab's storage when the search opens. A search
 * is saved only when it has text; the list is kept for `userId` alone.
 */
export function useRecentSearches(userId: string) {
  const [searches, setSearches] = useState(() => readRecentSearches(userId));

  return {
    searches,
    remember(text: string) {
      const search = normalizeRecentSearch(text);
      if (search === '') return;
      const next = addRecentSearch(searches, search);
      setSearches(next);
      writeRecentSearches(userId, next);
    },
    clear() {
      setSearches([]);
      clearStoredRecentSearches(userId);
    },
  };
}
