import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { getSessionEpoch } from '@/shared/api';
import { applicationKeys } from './application.keys';
import { fetchApplicationHistory } from './application.requests';

/**
 * The status history of one application, oldest first. Its errors are the default of the query
 * client. The `enabled` guard is the one of `useApplication`.
 */
export function useApplicationHistory(id: string) {
  const [mountedIn] = useState(getSessionEpoch);
  return useQuery({
    queryKey: applicationKeys.history(id),
    queryFn: ({ signal }) => fetchApplicationHistory(id, signal),
    enabled: () => getSessionEpoch() === mountedIn,
  });
}
