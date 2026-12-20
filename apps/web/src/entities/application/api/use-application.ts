import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { getSessionEpoch } from '@/shared/api';
import { applicationKeys } from './application.keys';
import { fetchApplication } from './application.requests';

/**
 * One application of the signed-in user. Its errors are the default of the query client: a
 * `ProblemDetailsError` for `application-not-found` and the other problems, a `ContractError` for a
 * response that does not match the schema. The `enabled` guard is the one of `useBoard`.
 */
export function useApplication(id: string) {
  const [mountedIn] = useState(getSessionEpoch);
  return useQuery({
    queryKey: applicationKeys.detail(id),
    queryFn: ({ signal }) => fetchApplication(id, signal),
    enabled: () => getSessionEpoch() === mountedIn,
  });
}
