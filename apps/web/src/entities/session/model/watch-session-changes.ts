import type { QueryClient } from '@tanstack/react-query';
import { endTokenSession, setAccessToken } from '@/shared/api';
import { sessionKeys } from '../api/session.keys';
import type { User } from '../api/session.schema';
import { endSession } from './end-session';
import {
  decideSessionChange,
  subscribeToSessionChanges,
  type LocalSession,
} from './session-broadcast';

/**
 * Follows sign-ins and sign-outs made in other tabs (see `decideSessionChange`). Returns the
 * function that stops it; the app root calls it on mount and cleans up on unmount.
 *
 * A session that ends here because of another tab only ends locally: it never sends
 * `POST /auth/logout`, which would end the session the other tab has just started.
 */
export function watchSessionChangesElsewhere(
  queryClient: QueryClient,
): () => void {
  return subscribeToSessionChanges((change) => {
    const action = decideSessionChange(localSession(queryClient), change);
    if (action === 'end') {
      endSession(queryClient, { reason: 'ended-elsewhere' });
    } else if (action === 'restart') {
      // Refuses every answer of the load in progress, then loads again with the current cookie.
      endTokenSession();
      void queryClient.resetQueries({ queryKey: sessionKeys.me() });
    } else if (action === 'forget-token') {
      setAccessToken(null);
    }
  });
}

/** This tab's session, read from the session query. */
function localSession(queryClient: QueryClient): LocalSession {
  const state = queryClient.getQueryState<User | null>(sessionKeys.me());
  if (state === undefined || state.status === 'pending') {
    return { status: 'pending' };
  }
  if (state.status === 'error') {
    return { status: 'error' };
  }
  if (state.data === null || state.data === undefined) {
    return { status: 'anonymous' };
  }
  return { status: 'authenticated', userId: state.data.id };
}
