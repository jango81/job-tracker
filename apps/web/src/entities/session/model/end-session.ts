import type { QueryClient } from '@tanstack/react-query';
import { setAccessToken } from '@/shared/api';
import { sessionKeys } from '../api/session.keys';

/**
 * Ends the session in this tab: drops the token, removes every cached query so the next user
 * never sees this user's data, and records the session as anonymous.
 */
export function endSession(queryClient: QueryClient): void {
  setAccessToken(null);
  queryClient.clear();
  queryClient.setQueryData(sessionKeys.me(), null);
}
