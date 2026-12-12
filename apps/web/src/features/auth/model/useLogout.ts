import {
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';
import { endSession } from '@/entities/session';
import { toErrorLogContext, whenRefreshSettled } from '@/shared/api';
import { logger } from '@/shared/lib';
import { useToast } from '@/shared/ui';
import { logout } from '../api/auth.requests';

/**
 * Signs the user out in this tab. A refresh still on its way to the server rotates the refresh
 * cookie, so logout waits for it; otherwise the rotated cookie would survive the logout. On success
 * the session ends and the route guard sends the user to `/login`. On failure the session is kept.
 */
export function useLogout(): UseMutationResult<void, Error, void> {
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationKey: ['session', 'logout'],
    retry: false,
    mutationFn: async () => {
      await whenRefreshSettled();
      await logout();
    },
    onSuccess: () => {
      endSession(queryClient);
    },
    onError: (error) => {
      logger.error('sign-out failed', toErrorLogContext(error));
      toast.show({
        title: 'Could not sign out. Check your connection and try again.',
        tone: 'error',
      });
    },
  });
}
