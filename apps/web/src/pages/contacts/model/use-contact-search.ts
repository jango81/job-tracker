import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router';
import { buildContactsSearch, readContactsSearch } from './contact-search';

/** The search text, and whether the URL does not show it yet. */
interface SearchStore {
  query: string;
  dirty: boolean;
}

/**
 * The search text of the contacts page, kept in `?q=`. It follows the board search: the typed text
 * is the source while the user works and is mirrored to the URL with `replace`, so typing never
 * loses characters and the history does not grow. The selected contact is kept in the URL too. A
 * navigation that is not a replace (a row picked, Back) reads the text again from the URL.
 */
export function useContactSearch() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const [store, setStore] = useState<SearchStore>(() => ({
    query: readContactsSearch(location.search).query,
    dirty: false,
  }));
  // The location the text was last read for.
  const [seenKey, setSeenKey] = useState(location.key);

  if (location.key !== seenKey) {
    setSeenKey(location.key);
    if (navigationType !== 'REPLACE') {
      setStore({
        query: readContactsSearch(location.search).query,
        dirty: false,
      });
    }
  }

  useEffect(() => {
    if (!store.dirty) return;
    const search = buildContactsSearch({
      query: store.query,
      contactId: readContactsSearch(location.search).contactId,
    });
    if (search === location.search) return;
    navigate(
      { pathname: location.pathname, search, hash: location.hash },
      { replace: true },
    );
  }, [store, location.search, location.pathname, location.hash, navigate]);

  return {
    query: store.query,
    setQuery: (query: string) => {
      setStore({ query, dirty: true });
    },
  };
}
