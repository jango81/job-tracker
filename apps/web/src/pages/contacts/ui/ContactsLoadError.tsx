import { Button } from '@/shared/ui';
import styles from './ContactsStates.module.css';

export interface ContactsLoadErrorProps {
  /** Changes with every failed load. It keys the alert, so each failure is announced again. */
  errorUpdateCount: number;
  /** A retry is running: the button shows its busy state and ignores clicks. */
  retrying: boolean;
  onRetry: () => void;
  /** Tells the page when the Try again button gets or loses focus. */
  onRetryFocusChange: (focused: boolean) => void;
}

/**
 * The contacts could not be loaded: a message and Try again. The page heading stays above it. The
 * button is not keyed, so it keeps its focus while a retry runs.
 */
export function ContactsLoadError({
  errorUpdateCount,
  retrying,
  onRetry,
  onRetryFocusChange,
}: ContactsLoadErrorProps) {
  return (
    <section className={styles.panel}>
      <div key={errorUpdateCount} role="alert" className={styles.message}>
        <p className={styles.title}>We could not load your contacts</p>
        <p className={styles.text}>Check your connection and try again.</p>
      </div>
      <Button
        variant="secondary"
        loading={retrying}
        onClick={onRetry}
        onFocus={() => {
          onRetryFocusChange(true);
        }}
        onBlur={() => {
          onRetryFocusChange(false);
        }}
      >
        Try again
      </Button>
    </section>
  );
}
