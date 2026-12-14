import {
  hashKey,
  type Mutation,
  type QueryClient,
} from '@tanstack/react-query';
import { clearUserStorage } from '@/shared/lib';
import { authenticateMutationKey, sessionKeys } from '../api/session.keys';

export interface ClearOtherUserDataOptions {
  /**
   * Keeps the sign-in that is still running. The sign-in calls `startSession` from its own success
   * callback, so the mutation is still pending there and must stay in the cache until it settles.
   */
  keepRunningSignIn?: boolean;
}

/**
 * Removes every cached query except the session query, every cached mutation and the values this
 * tab kept for users (the recent searches), so the next user never sees the data of the previous
 * one. Used by sign-in, sign-out and the end of a session. Internal to the slice: `index.ts` does
 * not export it.
 */
export function clearOtherUserData(
  queryClient: QueryClient,
  { keepRunningSignIn = false }: ClearOtherUserDataOptions = {},
): void {
  clearUserStorage();
  const sessionQueryHash = hashKey(sessionKeys.me());
  queryClient.removeQueries({
    predicate: (query) => query.queryHash !== sessionQueryHash,
  });
  const mutationCache = queryClient.getMutationCache();
  if (!keepRunningSignIn) {
    mutationCache.clear();
    return;
  }
  for (const mutation of mutationCache.getAll()) {
    if (!isRunningSignIn(mutation)) {
      mutationCache.remove(mutation);
    }
  }
}

function isRunningSignIn(mutation: Mutation): boolean {
  return (
    mutation.state.status === 'pending' &&
    hashKey(mutation.options.mutationKey ?? []) ===
      hashKey(authenticateMutationKey)
  );
}
