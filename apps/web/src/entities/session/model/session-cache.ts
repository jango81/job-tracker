import { hashKey, type QueryClient } from '@tanstack/react-query';
import { sessionKeys } from '../api/session.keys';

/**
 * Removes every cached query except the session query, and every cached mutation, so the next
 * user never sees the data of the previous one. Used by sign-in and sign-out. Internal to the
 * slice: `index.ts` does not export it.
 */
export function clearOtherUserData(queryClient: QueryClient): void {
  const sessionQueryHash = hashKey(sessionKeys.me());
  queryClient.removeQueries({
    predicate: (query) => query.queryHash !== sessionQueryHash,
  });
  queryClient.getMutationCache().clear();
}
