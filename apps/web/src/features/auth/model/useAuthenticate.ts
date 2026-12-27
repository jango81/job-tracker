import {
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';
import {
  authenticateMutationKey,
  fetchMe,
  startSession,
  type User,
} from '@/entities/session';

import { setAccessToken, startTokenSession } from '@/shared/api';
import { waitForServer } from '@/shared/server-wake';
import {
  login,
  logout,
  register,
  type Credentials,
} from '../api/auth.requests';
import {
  AccountLoadError,
  logUnexpectedAuthFailure,
  logUnmappedAuthPointers,
} from './auth-errors';

export type AuthMode = 'sign-in' | 'sign-up';

/**
 * How long the best-effort logout after a failed account load may take. Short, because the form
 * stays busy until it settles, and the refresh cookie expires on its own if it does not finish.
 */
const BEST_EFFORT_LOGOUT_TIMEOUT_MS = 3_000;

/**
 * Signs the user in (or creates the account) and starts the session in this tab.
 *
 * The token is stored in memory first, then `/auth/me` loads the account. If that load fails, the
 * token is dropped and the server session that the sign-in opened is ended (best effort), so a
 * half-finished sign-in never leaves a session behind. Mutations are not retried and are not
 * optimistic: a wrong password must not be submitted twice.
 *
 * The hook-level callbacks run once per request even when the form that started it has gone (for
 * example after a tab switch), so the session starts and an unexpected failure is logged exactly once.
 */
export function useAuthenticate(
  mode: AuthMode,
): UseMutationResult<User, Error, Credentials> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: authenticateMutationKey,
    mutationFn: async (credentials: Credentials): Promise<User> => {
      // Before the request, so no credentials reach a sleeping API; see `shared/server-wake`.
      await waitForServer();
      const request = mode === 'sign-in' ? login : register;
      const token = await request(credentials);
      try {
        // Throws a ContractError for a token that is not a JWT with a user id.
        startTokenSession(token);
      } catch (error: unknown) {
        // The server session that the sign-in opened must not be left behind.
        await endServerSessionQuietly();
        throw error;
      }
      try {
        return await fetchMe();
      } catch (error: unknown) {
        setAccessToken(null);
        await endServerSessionQuietly();
        throw new AccountLoadError(error);
      }
    },
    onSuccess: (user) => {
      startSession(queryClient, user);
    },
    onError: (error) => {
      logUnexpectedAuthFailure(error, mode);
      logUnmappedAuthPointers(error, mode);
    },
  });
}

/**
 * Ends the server session after a failed account load. Best effort: the request is not retried,
 * gives up after `BEST_EFFORT_LOGOUT_TIMEOUT_MS`, and its failure is neither logged nor shown, so
 * the user sees the account error that caused it. The refresh cookie expires on its own if this
 * call fails.
 */
async function endServerSessionQuietly(): Promise<void> {
  try {
    await logout({ timeoutMs: BEST_EFFORT_LOGOUT_TIMEOUT_MS });
  } catch {
    // Ignored on purpose; see the doc comment above.
  }
}
