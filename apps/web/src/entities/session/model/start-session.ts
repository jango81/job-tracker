import type { QueryClient } from '@tanstack/react-query';
import { sessionKeys } from '../api/session.keys';
import type { User } from '../api/session.schema';
import { publishSessionChange } from './session-broadcast';
import { clearOtherUserData } from './session-cache';

/**
 * Starts a session in this tab after sign-in: an `/auth/me` still in flight from the anonymous
 * start must not overwrite the new user, the signed-in account is written to the session query
 * and every query and mutation left from an earlier session is removed. The sign-in that is still
 * running stays in the mutation cache, because it is the caller of this function.
 */
export function startSession(queryClient: QueryClient, user: User): void {
  void queryClient.cancelQueries({ queryKey: sessionKeys.me() });
  queryClient.setQueryData(sessionKeys.me(), user);
  clearOtherUserData(queryClient, { keepRunningSignIn: true });
  // The refresh cookie now belongs to this user in every tab: a tab signed in as someone else
  // ends its session.
  publishSessionChange({ type: 'signed-in', userId: user.id });
}
