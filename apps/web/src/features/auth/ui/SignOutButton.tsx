import { Button } from '@/shared/ui';
import { useLogout } from '../model/useLogout';

/** Signs the user out of this tab. It shows a busy state while the sign-out request runs. */
export function SignOutButton() {
  const logoutMutation = useLogout();
  return (
    <Button
      variant="ghost"
      loading={logoutMutation.isPending}
      onClick={() => {
        logoutMutation.mutate();
      }}
    >
      Sign out
    </Button>
  );
}
