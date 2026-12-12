import { useEffect } from 'react';
import { useRouteError } from 'react-router';
import { toErrorLogContext } from '@/shared/api';
import { FullPageMessage } from '@/shared/ui';
import { logger } from '@/shared/lib';
import styles from './RouteErrorPage.module.css';

/**
 * The root error boundary. It catches a failed page render and a failed page chunk. It logs the
 * error once with the safe fields only, and never renders `error.message`: that text can hold
 * request details.
 */
export function RouteErrorPage() {
  const error = useRouteError();

  useEffect(() => {
    logger.error('route error', toErrorLogContext(error));
  }, [error]);

  return (
    <FullPageMessage
      title="Something went wrong"
      text="This page could not be loaded. Go back to your board and try again."
    >
      <a className={styles.link} href="/">
        Back to board
      </a>
    </FullPageMessage>
  );
}
