import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { getSessionEpoch } from '@/shared/api';
import { applicationKeys } from './application.keys';
import { fetchContacts } from './contact-list.requests';

/** Every contact of the signed-in user across applications. Its error handling is the default of the query client. */
export function useContacts() {
  const [mountedIn] = useState(getSessionEpoch);
  return useQuery({
    queryKey: applicationKeys.contacts(),
    queryFn: ({ signal }) => fetchContacts(signal),
    // The same guard as `useBoard`: a re-render after the session ended must not load the list again.
    enabled: () => getSessionEpoch() === mountedIn,
  });
}
