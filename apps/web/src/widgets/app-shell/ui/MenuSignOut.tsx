import { Loader2, LogOut } from 'lucide-react';
import { useLogout } from '@/features/auth';
import styles from './MenuSignOut.module.css';

/**
 * Sign out at the end of the mobile menu. It runs the same mutation as the sidebar's sign-out
 * button, and shows the same busy state while the request runs.
 */
export function MenuSignOut() {
  const logout = useLogout();
  const busy = logout.isPending;
  return (
    <button
      type="button"
      className={styles.signOut}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      onClick={() => {
        if (!busy) {
          logout.mutate();
        }
      }}
    >
      {busy ? (
        <Loader2 className={styles.spinner} size={19} aria-hidden="true" />
      ) : (
        <LogOut size={19} aria-hidden="true" />
      )}
      Sign out
    </button>
  );
}
