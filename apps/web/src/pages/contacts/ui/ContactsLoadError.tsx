import { Button } from '@/shared/ui';
import styles from './ContactsStates.module.css';

export interface ContactsLoadErrorProps {
  /** A retry is running: the button shows its busy state and ignores clicks. */
  retrying: boolean;
  onRetry: () => void;
}

/** The contacts could not be loaded: a message and Try again. The page heading stays above it. */
export function ContactsLoadError({
  retrying,
  onRetry,
}: ContactsLoadErrorProps) {
  return (
    <section className={styles.panel}>
      <div role="alert" className={styles.message}>
        <p className={styles.title}>We could not load your contacts</p>
        <p className={styles.text}>Check your connection and try again.</p>
      </div>
      <Button variant="secondary" loading={retrying} onClick={onRetry}>
        Try again
      </Button>
    </section>
  );
}
