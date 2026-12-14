import { Button } from '@/shared/ui';
import styles from './BoardLoadError.module.css';

export interface BoardLoadErrorProps {
  /** Changes with every failed load. It keys the alert, so each failure is announced again. */
  errorUpdateCount: number;
  /** A retry is running: the button shows its spinner and ignores clicks. */
  retrying: boolean;
  /** The load waits for a connection; it runs by itself when the connection returns. */
  offline: boolean;
  onRetry: () => void;
  /** Tells the page when the Try again button gets or loses focus. */
  onRetryFocusChange: (focused: boolean) => void;
}

/**
 * The first board load failed: the message and Try again. The page heading stays above it. The
 * button is not keyed, so it keeps its focus while a retry runs.
 */
export function BoardLoadError({
  errorUpdateCount,
  retrying,
  offline,
  onRetry,
  onRetryFocusChange,
}: BoardLoadErrorProps) {
  return (
    <section className={styles.panel}>
      <div key={errorUpdateCount} role="alert" className={styles.message}>
        <p className={styles.title}>We could not load your board</p>
        <p className={styles.text}>
          {offline
            ? 'You are offline. The board loads when you reconnect.'
            : 'Check your connection and try again.'}
        </p>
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
