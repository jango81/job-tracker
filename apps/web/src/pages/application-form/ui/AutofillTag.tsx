import { Link } from 'lucide-react';
import styles from './AutofillMarks.module.css';

export interface AutofillTagProps {
  id: string;
  kind: 'fromLink' | 'notFound';
}

/** The tag in a field's label line. */
export function AutofillTag({ id, kind }: AutofillTagProps) {
  return (
    <span id={id} className={styles.tag} data-kind={kind}>
      {kind === 'fromLink' ? (
        <>
          <Link size={12} aria-hidden="true" />
          From link
        </>
      ) : (
        'Not found'
      )}
    </span>
  );
}
