import { Button } from '@/shared/ui';
import styles from './NoMatches.module.css';

export interface NoMatchesProps {
  /** The trimmed search text. Empty when only a chip hides the applications. */
  query: string;
  /** Clears the search text and the chip, so the columns come back. */
  onClear: () => void;
}

/** The panel that replaces the columns when the search or the chip hides every application. */
export function NoMatches({ query, onClear }: NoMatchesProps) {
  return (
    <div className={styles.panel}>
      {query !== '' ? (
        <>
          <p className={styles.title}>No applications match “{query}”</p>
          <p className={styles.hint}>
            Check the spelling or clear the filters.
          </p>
        </>
      ) : (
        <p className={styles.title}>No applications match this filter</p>
      )}
      <Button variant="secondary" onClick={onClear}>
        Clear filters
      </Button>
    </div>
  );
}
