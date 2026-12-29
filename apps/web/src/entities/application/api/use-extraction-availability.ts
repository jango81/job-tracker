import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { getSessionEpoch } from '@/shared/api';
import { applicationKeys } from './application.keys';
import { fetchExtractionAvailability } from './vacancy-extraction.requests';

/**
 * The autofill availability and quota. It is read again on every visit, and never retried: without
 * it the form simply has no autofill. `networkMode: 'always'` makes an offline read fail at once
 * instead of waiting for the network, because the form awaits it after a failed autofill. The
 * `enabled` guard is the one of `useBoard`.
 */
export function useExtractionAvailability({ enabled }: { enabled: boolean }) {
  const [mountedIn] = useState(getSessionEpoch);
  return useQuery({
    queryKey: applicationKeys.extractionAvailability(),
    queryFn: ({ signal }) => fetchExtractionAvailability(signal),
    enabled: () => enabled && getSessionEpoch() === mountedIn,
    refetchOnMount: 'always',
    retry: false,
    networkMode: 'always',
  });
}
