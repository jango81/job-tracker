import {
  api,
  getAccessToken,
  parseResponse,
  ProblemDetailsError,
  refreshAccessToken,
  setAccessToken,
} from '@/shared/api';
import { waitForServer } from '@/shared/server-wake';
import { userSchema, type User } from './session.schema';

/** The signed-in account, or a `ContractError` / `ProblemDetailsError` when the request fails. */
export async function fetchMe(signal?: AbortSignal): Promise<User> {
  const res = await api.get('/auth/me', { signal });
  return parseResponse(userSchema, res.data, 'GET /auth/me');
}

/**
 * Restores the session on load: refreshes the access token when none is in memory, then asks
 * for the account. Resolves to `null` when the session is gone (anonymous). Any other failure is
 * rethrown, so the query shows it as an error.
 */
export async function loadSession(signal?: AbortSignal): Promise<User | null> {
  try {
    if (getAccessToken() === null) {
      // Before the refresh, so a sleeping API never gets it; see `shared/server-wake`.
      await waitForServer(signal);
      await refreshAccessToken();
    }
    return await fetchMe(signal);
  } catch (error: unknown) {
    if (error instanceof ProblemDetailsError && error.status === 401) {
      setAccessToken(null);
      return null;
    }
    throw error;
  }
}
