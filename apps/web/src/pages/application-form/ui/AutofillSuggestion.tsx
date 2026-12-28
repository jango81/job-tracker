import { Button } from '@/shared/ui';
import { FIELD_NAMES } from '../model/autofill-copy';
import type { AutofillField } from '../model/autofill-draft';
import styles from './AutofillMarks.module.css';

export interface AutofillSuggestionProps {
  field: AutofillField;
  /** The id of the text, which describes the field. */
  textId: string;
  value: string;
  onUse: () => void;
  onKeep: () => void;
}

/** The page's value next to the user's own text. It is shown as plain text. */
export function AutofillSuggestion({
  field,
  textId,
  value,
  onUse,
  onKeep,
}: AutofillSuggestionProps) {
  return (
    <div
      role="group"
      aria-label={`${FIELD_NAMES[field]} found on the page`}
      className={styles.suggestion}
    >
      <p id={textId} className={styles.found}>
        <span className={styles.foundLabel}>On the page:</span>{' '}
        {field === 'notes' ? value : <strong>{value}</strong>}
      </p>
      <div className={styles.actions}>
        <Button variant="secondary" onClick={onUse}>
          Use this
        </Button>
        <Button variant="ghost" onClick={onKeep}>
          Keep mine
        </Button>
      </div>
    </div>
  );
}
