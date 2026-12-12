import {
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';
import { endSession } from '@/entities/session';
import {
  beginLogout,
  endLogout,
  SessionEndedError,
  toErrorLogContext,
  whenRefreshSettled,
  withLogoutLock,
} from '@/shared/api';
import { logger } from '@/shared/lib';
import { useToast } from '@/shared/ui';
import { logout } from '../api/auth.requests';
import { signOutFailureMessage } from './sign-out-message';

/**
 * Signs the user out in this tab.
 *
 * The logout gate is raised first: until the logout ends, no token refresh is sent, so the refresh
 * cookie cannot rotate during the logout. A refresh that is already on its way to the server is
 * waited for, because its rotated cookie would survive the logout otherwise. The gate covers this
 * tab only, so the logout request also takes the cross-tab refresh lock: no other tab can rotate
 * the cookie while it runs, and the logout sends the newest cookie. If another tab ends this
 * session while the logout waits, the logout is not sent: the cookie may belong to another user.
 *
 * On success the session ends as a sign-out, so the route guard does not pass the page the user was
 * on to `/login` as the return path. On failure the session is kept and the gate is lowered again.
 */
export function useLogout(): UseMutationResult<void, Error, void> {
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationKey: ['session', 'logout'],
    retry: false,
    mutationFn: async () => {
      beginLogout();
      await whenRefreshSettled();
      await withLogoutLock(() => logout());
    },
    onSuccess: () => {
      endSession(queryClient, { reason: 'signed-out' });
    },
    onError: (error) => {
      endLogout();
      // The session already ended while the logout ran (another tab signed out or signed in as
      // someone else): the user is signed out, so there is no failure to report.
      if (error instanceof SessionEndedError) {
        return;
      }
      logger.error('sign-out failed', toErrorLogContext(error));
      toast.show({ title: signOutFailureMessage(error), tone: 'error' });
    },
  });
}
