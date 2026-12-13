import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { getSessionEpoch } from '@/shared/api';
import { applicationKeys } from './application.keys';
import { fetchBoard } from './application.requests';

/** The board of the signed-in user. Its error handling is the default of the query client. */
export function useBoard() {
  const [mountedIn] = useState(getSessionEpoch);
  return useQuery({
    queryKey: applicationKeys.board(),
    queryFn: ({ signal }) => fetchBoard(signal),
    // When the session ends, the cache is cleared while the page may still be mounted, and a late
    // re-render would load the board again. The token is not checked instead: a signed-in user
    // without one in memory must still send the request, which then refreshes it.
    enabled: () => getSessionEpoch() === mountedIn,
  });
}
