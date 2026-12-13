import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router';
import { type BoardFilter, parseBoardFilter } from './filter-board';

/** The board filters that live in the URL. */
export interface BoardFilterState {
  filter: BoardFilter;
}

/** Reads the filters from a query string. Parameters that are not filters are ignored. */
export function readBoardFilters(search: string): BoardFilterState {
  return {
    filter: parseBoardFilter(new URLSearchParams(search).get('filter')),
  };
}

/**
 * Writes the filters into a query string and keeps every other parameter. `all` removes the
 * parameter. Returns '' when no parameter is left, so the URL has no `?`.
 */
export function writeBoardFilters(
  search: string,
  state: BoardFilterState,
): string {
  const params = new URLSearchParams(search);
  if (state.filter === 'all') {
    params.delete('filter');
  } else {
    params.set('filter', state.filter);
  }
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

/**
 * The board filters, kept in state while the user works and mirrored to the URL with `replace`,
 * so the history does not grow. The router applies a navigation later than the state, so the URL
 * can lag behind quick changes; it is therefore read again only after a navigation that is not a
 * replace (a link to the board, Back). Nothing else replaces the URL while the board is open.
 */
export function useBoardFilters() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const [state, setState] = useState(() => readBoardFilters(location.search));

  useEffect(() => {
    if (navigationType === 'REPLACE') return;
    setState(readBoardFilters(location.search));
  }, [location.key, location.search, navigationType]);

  function setFilter(filter: BoardFilter) {
    const next: BoardFilterState = { ...state, filter };
    setState(next);
    // Always written, even when it equals the current URL: an earlier write may still be pending.
    navigate(
      {
        pathname: location.pathname,
        search: writeBoardFilters(location.search, next),
        hash: location.hash,
      },
      { replace: true },
    );
  }

  return { filter: state.filter, setFilter };
}
