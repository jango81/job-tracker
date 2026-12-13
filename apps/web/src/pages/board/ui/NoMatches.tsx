import { Button } from '@/shared/ui';
import styles from './NoMatches.module.css';

export interface NoMatchesProps {
  /** Clears the filter, so the columns come back. */
  onClear: () => void;
}

/** The panel that replaces the columns when the filter hides every application. */
export function NoMatches({ onClear }: NoMatchesProps) {
  return (
    <div className={styles.panel}>
      <p className={styles.title}>No applications match this filter</p>
      <Button variant="secondary" onClick={onClear}>
        Clear filters
      </Button>
    </div>
  );
}
