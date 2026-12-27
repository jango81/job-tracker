import { Button } from '@/shared/ui';
import styles from './ContactsStates.module.css';

export interface ContactsNoMatchProps {
  /** The search text as the user sees it, without the spaces at its ends. */
  query: string;
  /** Clears the search text; the caller moves focus to the search field. */
  onClear: () => void;
}

/**
 * The panel of the contacts page when the search matches no row. The search field stays above it,
 * so the user can correct the text or clear it.
 */
export function ContactsNoMatch({ query, onClear }: ContactsNoMatchProps) {
  return (
    <section className={styles.panel}>
      <p className={styles.title}>No contacts match “{query}”</p>
      <p className={styles.text}>Check the spelling or clear the search.</p>
      <Button variant="secondary" onClick={onClear}>
        Clear search
      </Button>
    </section>
  );
}
