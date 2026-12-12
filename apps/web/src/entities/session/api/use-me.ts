import { useQuery } from '@tanstack/react-query';
import type { User } from './session.schema';
import { sessionKeys } from './session.keys';
import { loadSession } from './session.requests';

export type SessionState =
  | { status: 'pending' }
  | { status: 'authenticated'; user: User }
  | { status: 'anonymous' }
  | { status: 'error'; error: Error; retry: () => void };

/**
 * The current session. It is loaded once and kept: it changes only through sign-in, sign-out or
 * expiry, which write the cache themselves. A failed load is not retried automatically, so the
 * page shows the error and the user chooses `retry`.
 */
export function useMe(): SessionState {
  const query = useQuery({
    queryKey: sessionKeys.me(),
    queryFn: ({ signal }) => loadSession(signal),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    // A failed load stays failed until the user retries. Without this, every component that mounts
    // while the session is in error starts a new load, which puts the query back to pending.
    retryOnMount: false,
    refetchOnWindowFocus: false,
  });

  if (query.isError) {
    return {
      status: 'error',
      error: query.error,
      retry: () => {
        void query.refetch();
      },
    };
  }
  if (query.isPending) {
    return { status: 'pending' };
  }
  if (query.data === null) {
    return { status: 'anonymous' };
  }
  return { status: 'authenticated', user: query.data };
}
