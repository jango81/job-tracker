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
import { logout } from '@/features/auth';
import { setAccessToken } from '@/shared/api';
import { login, register, type Credentials } from '../api/auth.requests';
import {
  AccountLoadError,
  logUnexpectedAuthFailure,
  logUnmappedAuthPointers,
} from './auth-errors';

export type AuthMode = 'sign-in' | 'sign-up';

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
      const request = mode === 'sign-in' ? login : register;
      setAccessToken(await request(credentials));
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
 * and its failure is neither logged nor shown, so the user sees the account error that caused it.
 * The refresh cookie expires on its own if this call fails.
 */
async function endServerSessionQuietly(): Promise<void> {
  try {
    await logout();
  } catch {
    // Ignored on purpose; see the doc comment above.
  }
}
