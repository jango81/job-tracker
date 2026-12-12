import {
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';
import { fetchMe, startSession, type User } from '@/entities/session';
import { setAccessToken } from '@/shared/api';
import { login, register, type Credentials } from '../api/auth.requests';

export type AuthMode = 'sign-in' | 'sign-up';

/**
 * Signs the user in (or creates the account) and starts the session in this tab.
 *
 * The token is stored in memory first, then `/auth/me` loads the account. If that load fails the
 * token is dropped again, so a half-finished sign-in never leaves a session behind. Mutations are
 * not retried and are not optimistic: a wrong password must not be submitted twice.
 */
export function useAuthenticate(
  mode: AuthMode,
): UseMutationResult<User, Error, Credentials> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (credentials: Credentials): Promise<User> => {
      const request = mode === 'sign-in' ? login : register;
      setAccessToken(await request(credentials));
      try {
        return await fetchMe();
      } catch (error: unknown) {
        setAccessToken(null);
        throw error;
      }
    },
    onSuccess: (user) => {
      startSession(queryClient, user);
    },
  });
}
