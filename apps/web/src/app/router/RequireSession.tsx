import { useEffect, useState } from 'react';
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
    return (
      <Navigate
        to="/login"
        replace
        // A sign-out does not pass the page on: the user chose to leave it.
        state={session.signedOut ? undefined : { from: location }}
      />
    );
  }
  if (session.status === 'error') {
    return (
      // A new rate limit is a new screen: keyed by its end time, so the countdown starts fresh.
      <AccountLoadFailed
        key={session.retryAt ?? 'no-wait'}
        retryAt={session.retryAt}
        onRetry={session.retry}
      />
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

interface AccountLoadFailedProps {
  /** When a rate limit ends (milliseconds since the epoch), or null when there is no wait. */
  retryAt: number | null;
  onRetry: () => void;
}

/**
 * The error screen of a failed session load. After a rate limit the retry is disabled with the
 * time left, and it is enabled again when the wait ends.
 */
function AccountLoadFailed({ retryAt, onRetry }: AccountLoadFailedProps) {
  // The clock is read on mount and when the wait ends, so rendering itself stays pure.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (retryAt === null) {
      return undefined;
    }
    const timer = setTimeout(
      () => {
        setNow(Date.now());
      },
      Math.max(retryAt - Date.now(), 0),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [retryAt]);

  const remainingMs = retryAt === null ? 0 : retryAt - now;
  const waiting = remainingMs > 0;
  const seconds = Math.ceil(remainingMs / 1000);
  return (
    <FullPageMessage
      title="We could not load your account"
      text={
        waiting
          ? `Too many attempts. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`
          : 'Check your connection and try again.'
      }
    >
      <Button onClick={onRetry} disabled={waiting}>
        Try again
      </Button>
    </FullPageMessage>
  );
}
