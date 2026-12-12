import { Navigate, Outlet, useLocation } from 'react-router';
import { SessionUser, useMe } from '@/entities/session';
import { SignOutButton } from '@/features/auth';
import { Button, FullPageMessage } from '@/shared/ui';
import styles from './RequireSession.module.css';

/**
 * The guard of every route except `/login`. It is the only place that sends an anonymous user to
 * the sign-in page. A failed session load is shown as an error with a retry, not as a redirect.
 */
export function RequireSession() {
  const session = useMe();
  const location = useLocation();

  // RootLayout shows the loader while the session loads, so a page never sees this state.
  if (session.status === 'pending') {
    return null;
  }
  if (session.status === 'anonymous') {
    // The page the user asked for travels in the state, so sign-in can return them there.
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  if (session.status === 'error') {
    return (
      <FullPageMessage
        title="We could not load your account"
        text="Check your connection and try again."
      >
        <Button onClick={session.retry}>Try again</Button>
      </FullPageMessage>
    );
  }
  // Stopgap: the account and sign-out sit above every protected page until the sidebar (15.1).
  return (
    <>
      <header className={styles.header}>
        <SessionUser user={session.user} />
        <SignOutButton />
      </header>
      <Outlet />
    </>
  );
}
