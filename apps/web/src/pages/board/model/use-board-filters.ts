import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router';
import { type BoardFilter, parseBoardFilter } from './filter-board';

/** The board filters that live in the URL: the search text and the next-step chip. */
export interface BoardFilterState {
  query: string;
  filter: BoardFilter;
}

/** Reads the next-step chip from a query string. Any value that is not a chip means `all`. */
export function readBoardFilters(search: string): { filter: BoardFilter } {
  return {
    filter: parseBoardFilter(new URLSearchParams(search).get('filter')),
  };
}

/** Reads the search text from a query string, exactly as written. */
export function readSearchQuery(search: string): string {
  return new URLSearchParams(search).get('q') ?? '';
}

/**
 * Applies the given filters to a query string and keeps every other parameter. An empty query and
 * `all` remove their parameters. A key that is not given is left as it is. Returns '' when no
 * parameter is left, so the URL has no `?`.
 */
export function writeBoardFilters(
  search: string,
  patch: Partial<BoardFilterState>,
): string {
  const params = new URLSearchParams(search);
  if (patch.query !== undefined) {
    setOrDelete(params, 'q', patch.query);
  }
  if (patch.filter !== undefined) {
    setOrDelete(params, 'filter', patch.filter === 'all' ? '' : patch.filter);
  }
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

function setOrDelete(params: URLSearchParams, name: string, value: string) {
  if (value === '') {
    params.delete(name);
  } else {
    params.set(name, value);
  }
}

function readState(search: string): BoardFilterState {
  return { ...readBoardFilters(search), query: readSearchQuery(search) };
}

/** The filter state, and whether the URL does not show it yet. */
interface FilterStore {
  state: BoardFilterState;
  dirty: boolean;
}

/**
 * The board filters. The state is the source while the user works, and it is mirrored to the URL
 * with `replace`, so the history does not grow. Each change is applied to the latest state, so two
 * changes in one event (the text, then a chip) both survive, and the URL is written from the state
 * after the render, so typing never loses characters. A location that is not a replace (a link to
 * the board, Back) is read again from the URL while rendering.
 */
export function useBoardFilters() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const [store, setStore] = useState<FilterStore>(() => ({
    state: readState(location.search),
    dirty: false,
  }));
  // The location the state was last read for.
  const [seenKey, setSeenKey] = useState(location.key);

  if (location.key !== seenKey) {
    setSeenKey(location.key);
    if (navigationType !== 'REPLACE') {
      setStore({ state: readState(location.search), dirty: false });
    }
  }

  useEffect(() => {
    if (!store.dirty) return;
    const search = writeBoardFilters(location.search, store.state);
    if (search === location.search) return;
    navigate(
      { pathname: location.pathname, search, hash: location.hash },
      { replace: true },
    );
  }, [store, location.search, location.pathname, location.hash, navigate]);

  function update(patch: Partial<BoardFilterState>) {
    setStore((previous) => ({
      state: { ...previous.state, ...patch },
      dirty: true,
    }));
  }

  return {
    query: store.state.query,
    filter: store.state.filter,
    setQuery: (query: string) => update({ query }),
    setFilter: (filter: BoardFilter) => update({ filter }),
    clearFilters: () => update({ query: '', filter: 'all' }),
  };
}
