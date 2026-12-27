import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router';
import { buildContactsSearch, readContactsSearch } from './contact-search';

/**
 * The search text, and whether the URL does not show it yet. `keepSelection` is the screen the text
 * was typed on: an edit in one-pane mode (below 1249px) drops the selected contact from the URL.
 */
interface SearchStore {
  query: string;
  dirty: boolean;
  keepSelection: boolean;
}

/**
 * The search text of the contacts page, kept in `?q=`. It follows the board search: the typed text
 * is the source while the user works and is mirrored to the URL with `replace`, so typing never
 * loses characters and the history does not grow. A navigation that is not a replace (a row picked,
 * Back) reads the text again from the URL.
 *
 * The selected contact stays in the URL while the user edits the text only when `keepSelection` is
 * set (two-pane mode, from 1249px). In one-pane mode the list is the whole screen, so an edit drops
 * `?contact=`: a contact that the new text brings back must not replace the list under the user's
 * hands.
 */
export function useContactSearch({
  keepSelection,
}: {
  keepSelection: boolean;
}) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const [store, setStore] = useState<SearchStore>(() => ({
    query: readContactsSearch(location.search).query,
    dirty: false,
    keepSelection,
  }));
  // The location the text was last read for.
  const [seenKey, setSeenKey] = useState(location.key);

  if (location.key !== seenKey) {
    setSeenKey(location.key);
    if (navigationType !== 'REPLACE') {
      setStore({
        query: readContactsSearch(location.search).query,
        dirty: false,
        keepSelection,
      });
    }
  }

  useEffect(() => {
    if (!store.dirty) return;
    const search = buildContactsSearch({
      query: store.query,
      contactId: store.keepSelection
        ? readContactsSearch(location.search).contactId
        : null,
    });
    if (search === location.search) return;
    navigate(
      { pathname: location.pathname, search, hash: location.hash },
      { replace: true },
    );
  }, [store, location.search, location.pathname, location.hash, navigate]);

  return {
    query: store.query,
    // The contact the URL names, read in render. While a one-pane edit is not in the URL yet, it is
    // none: the URL still has the contact for one commit, and that commit must not show its detail.
    contactId:
      store.dirty && !store.keepSelection
        ? null
        : readContactsSearch(location.search).contactId,
    setQuery: (query: string) => {
      setStore({ query, dirty: true, keepSelection });
    },
  };
}
