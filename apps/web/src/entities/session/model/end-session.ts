import type { QueryClient } from '@tanstack/react-query';
import { endTokenSession } from '@/shared/api';
import { sessionKeys } from '../api/session.keys';
import type { User } from '../api/session.schema';
import { publishSessionChange } from './session-broadcast';
import { clearOtherUserData } from './session-cache';

/**
 * Why the session ends:
 * - `expired`: the refresh was refused. The route guard keeps the page as the return path, so the
 *   same user can sign in again and continue.
 * - `signed-out`: the user signed out in this tab.
 * - `ended-elsewhere`: another tab signed out, or signed in as someone else.
 *
 * Both of the last two set the signed-out flag: the anonymous state says so, and the route guard
 * sends the user to `/login` without the page they were on as the return path.
 */
export type EndSessionReason = 'expired' | 'signed-out' | 'ended-elsewhere';

export interface EndSessionOptions {
  reason?: EndSessionReason;
}

/**
 * Ends the session in this tab: drops the token, removes every other cached query and mutation so
 * the next user never sees this user's data, and records the session as anonymous.
 *
 * The session query itself is kept, not removed: a mounted `useMe` observes it, so it turns
 * anonymous in place without a re-render trigger.
 *
 * Only a sign-out in this tab is announced to the other tabs. An expiry is not: a refused refresh
 * can be local to this tab. A session that ended because of another tab is not announced again.
 */
export function endSession(
  queryClient: QueryClient,
  { reason = 'expired' }: EndSessionOptions = {},
): void {
  // Read before the cache is cleared: the other tabs need to know whose session ended.
  const user = queryClient.getQueryData<User | null>(sessionKeys.me());
  endTokenSession();
  // An `/auth/me` still in flight must not land on the kept query after the null below.
  void queryClient.cancelQueries({ queryKey: sessionKeys.me() });
  // Removes the signed-out flag of an earlier end too: only this call decides whether it is set.
  clearOtherUserData(queryClient);
  if (reason !== 'expired') {
    // Written before the session turns anonymous, so an observer never sees anonymous without it.
    // It is kept without a garbage collection timer: a route change must not drop the reason.
    queryClient.setQueryDefaults(sessionKeys.signedOut(), { gcTime: Infinity });
    queryClient.setQueryData(sessionKeys.signedOut(), true);
  }
  queryClient.setQueryData(sessionKeys.me(), null);
  if (reason === 'signed-out' && user) {
    publishSessionChange({ type: 'signed-out', userId: user.id });
  }
}
