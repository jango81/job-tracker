import { Link } from 'react-router';
import { FullPageMessage } from '@/shared/ui';
import styles from './NotFoundPage.module.css';

/** Shown for a path that matches no route. */
export function NotFoundPage() {
  return (
    <FullPageMessage
      title="Page not found"
      text="The page you opened does not exist or was moved."
    >
      <Link className={styles.link} to="/">
        Back to board
      </Link>
    </FullPageMessage>
  );
}
