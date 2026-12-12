import type { QueryClient } from '@tanstack/react-query';
import { endTokenSession } from '@/shared/api';
import { sessionKeys } from '../api/session.keys';
import { clearOtherUserData } from './session-cache';

export interface EndSessionOptions {
  /**
   * The user signed out. The anonymous state then says so, and the route guard sends the user to
   * `/login` without the page they were on as the return path.
   */
  signedOut?: boolean;
}

/**
 * Ends the session in this tab: drops the token, removes every other cached query and mutation so
 * the next user never sees this user's data, and records the session as anonymous.
 *
 * The session query itself is kept, not removed: a mounted `useMe` observes it, so it turns
 * anonymous in place without a re-render trigger.
 */
export function endSession(
  queryClient: QueryClient,
  { signedOut = false }: EndSessionOptions = {},
): void {
  endTokenSession();
  // An `/auth/me` still in flight must not land on the kept query after the null below.
  void queryClient.cancelQueries({ queryKey: sessionKeys.me() });
  // Removes the signed-out flag of an earlier end too: only this call decides whether it is set.
  clearOtherUserData(queryClient);
  if (signedOut) {
    // Written before the session turns anonymous, so an observer never sees anonymous without it.
    // It is kept without a garbage collection timer: a route change must not drop the reason.
    queryClient.setQueryDefaults(sessionKeys.signedOut(), { gcTime: Infinity });
    queryClient.setQueryData(sessionKeys.signedOut(), true);
  }
  queryClient.setQueryData(sessionKeys.me(), null);
}
