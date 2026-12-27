import { Search, X } from 'lucide-react';
import type { KeyboardEvent, RefObject } from 'react';
import { VisuallyHidden } from '@/shared/ui';
import {
  QUICK_FILTER_LABELS,
  type QuickFilter,
} from '../../model/mobile-search/quick-filters';
import styles from './SearchField.module.css';

export interface SearchFieldProps {
  query: string;
  quick: QuickFilter | null;
  inputRef: RefObject<HTMLInputElement | null>;
  onQueryChange: (query: string) => void;
  /** Removes the quick filter token, from its button or from Backspace in an empty field. */
  onRemoveQuick: () => void;
  onClear: () => void;
  /** Enter: the text is saved as a recent search. */
  onSubmit: () => void;
}

/** The search field of the layer: the search icon, the quick filter token, the text and Clear. */
export function SearchField({
  query,
  quick,
  inputRef,
  onQueryChange,
  onRemoveQuick,
  onClear,
  onSubmit,
}: SearchFieldProps) {
  const quickLabel = quick === null ? null : QUICK_FILTER_LABELS[quick];

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      // Enter that confirms an input method's candidate is part of the text, not a search.
      if (!event.nativeEvent.isComposing) {
        onSubmit();
      }
    } else if (
      event.key === 'Backspace' &&
      // A held key repeats; one press removes the token, not every repeat of it.
      !event.repeat &&
      query === '' &&
      quick !== null
    ) {
      onRemoveQuick();
    }
  }

  return (
    <div className={styles.field}>
      <Search
        className={styles.icon}
        size={18}
        strokeWidth={2.2}
        aria-hidden="true"
      />
      {quickLabel === null ? null : (
        <span className={styles.token}>
          {quickLabel}
          <button
            type="button"
            className={styles.tokenRemove}
            aria-label={`Remove filter ${quickLabel}`}
            onClick={onRemoveQuick}
          >
            <X size={13} strokeWidth={2.6} aria-hidden="true" />
          </button>
        </span>
      )}
      <label className={styles.inputLabel}>
        <VisuallyHidden>Search applications and contacts</VisuallyHidden>
        <input
          ref={inputRef}
          type="search"
          className={styles.input}
          value={query}
          placeholder={
            quick === null ? 'Company, role or contact' : 'Narrow down…'
          }
          autoComplete="off"
          enterKeyHint="search"
          onChange={(event) => {
            onQueryChange(event.target.value);
          }}
          onKeyDown={handleKeyDown}
        />
      </label>
      {query !== '' || quick !== null ? (
        <button
          type="button"
          className={styles.clear}
          aria-label="Clear search"
          onClick={onClear}
        >
          <span className={styles.clearIcon} aria-hidden="true">
            <X size={11} strokeWidth={3.4} />
          </span>
        </button>
      ) : null}
    </div>
  );
}
