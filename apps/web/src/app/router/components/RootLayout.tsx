import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useEffect } from 'react';
import { Outlet } from 'react-router';
import {
  endSession,
  useMe,
  watchSessionChangesElsewhere,
} from '@/entities/session';
import { onSessionExpired } from '@/shared/api';
import { ServerWakeNotice } from '@/shared/server-wake';
import styles from './RootLayout.module.css';

/**
 * The root of every page. It waits for the session to load (one full-page loader), then renders
 * the page for every status. Who may see which page is decided by the route guards
 * (`RequireSession`, `RedirectIfSignedIn`), not here.
 *
 * It also ends the session in this tab when the API refuses the refresh, or when another tab
 * signs out or signs in as someone else. The guard then sends a protected page to `/login`.
 */
export function RootLayout() {
  const session = useMe();
  const queryClient = useQueryClient();

  useEffect(
    () =>
      onSessionExpired(() => {
        endSession(queryClient);
      }),
    [queryClient],
  );

  useEffect(() => watchSessionChangesElsewhere(queryClient), [queryClient]);

  // The notice sits outside the branch, so it stays mounted when the session state changes.
  return (
    <>
      {session.status === 'pending' ? (
        <div className={styles.loader} role="status" aria-label="Loading…">
          <Loader2 className={styles.spinner} size={24} aria-hidden="true" />
          <span className={styles.visuallyHidden}>Loading…</span>
        </div>
      ) : (
        <Outlet />
      )}
      <ServerWakeNotice />
    </>
  );
}
