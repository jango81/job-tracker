import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { endSession, useMe } from '@/entities/session';
import { onSessionExpired } from '@/shared/api';
import styles from './RootLayout.module.css';

/**
 * The root of every page. It waits for the session to load (one full-page loader), then renders
 * the page for every status. Redirecting anonymous users is the route guard's job (task 13.5).
 *
 * It also ends the session in this tab when the API refuses the refresh, and sends the user to
 * `/login`. The page they were on is passed as router state, so sign-in can return them there.
 */
export function RootLayout() {
  const session = useMe();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(
    () =>
      onSessionExpired(() => {
        endSession(queryClient);
        void navigate('/login', { replace: true, state: { from: location } });
      }),
    [location, queryClient, navigate],
  );

  if (session.status === 'pending') {
    return (
      <div className={styles.loader} role="status" aria-label="Loading…">
        <Loader2 className={styles.spinner} size={24} aria-hidden="true" />
        <span className={styles.visuallyHidden}>Loading…</span>
      </div>
    );
  }

  return <Outlet />;
}
