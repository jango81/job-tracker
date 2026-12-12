import { useQuery, useQueryClient } from '@tanstack/react-query';
import { clearTransientCooldown, refreshCooldown } from '@/shared/api';
import type { User } from './session.schema';
import { sessionKeys } from './session.keys';
import { loadSession } from './session.requests';

export type SessionState =
  | { status: 'pending' }
  | { status: 'authenticated'; user: User }
  | {
      status: 'anonymous';
      /** True when the session ended by a sign-out, so the guard passes no return path. */
      signedOut: boolean;
    }
  | {
      status: 'error';
      error: Error;
      retry: () => void;
      /**
       * When the user may try again after a rate limit (milliseconds since the epoch), or null.
       * A transient failure has no wait, so its retry is never disabled.
       */
      retryAt: number | null;
    };

/**
 * The current session. It is loaded once and kept: it changes only through sign-in, sign-out or
 * expiry, which write the cache themselves. A failed load is not retried automatically, so the
 * page shows the error and the user chooses `retry`. An explicit retry skips a short transient
 * refresh cooldown, but never a rate limit.
 */
export function useMe(): SessionState {
  const queryClient = useQueryClient();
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
    const cooldown = refreshCooldown();
    return {
      status: 'error',
      error: query.error,
      retryAt: cooldown?.rateLimited === true ? cooldown.until : null,
      retry: () => {
        clearTransientCooldown();
        void query.refetch();
      },
    };
  }
  if (query.isPending) {
    return { status: 'pending' };
  }
  if (query.data === null) {
    return {
      status: 'anonymous',
      signedOut: queryClient.getQueryData(sessionKeys.signedOut()) === true,
    };
  }
  return { status: 'authenticated', user: query.data };
}
