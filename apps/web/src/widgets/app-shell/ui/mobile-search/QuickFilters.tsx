import { useId } from 'react';
import {
  QUICK_FILTER_LABELS,
  QUICK_FILTERS,
  type QuickFilter,
} from '../../model/mobile-search/quick-filters';
import styles from './QuickFilters.module.css';

export interface QuickFiltersProps {
  /** The number behind each filter. Without it, the filters show no counts (the board is loading). */
  counts?: Record<QuickFilter, number>;
  onPick: (filter: QuickFilter) => void;
}

/** The quick filters. Picking one puts it in the field as a token that narrows the results. */
export function QuickFilters({ counts, onPick }: QuickFiltersProps) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={styles.section}>
      <h2 id={headingId} className={styles.title}>
        Quick filters
      </h2>
      <div className={styles.chips}>
        {QUICK_FILTERS.map((filter) => (
          <button
            key={filter}
            type="button"
            className={styles.chip}
            data-filter={filter}
            onClick={() => {
              onPick(filter);
            }}
          >
            <span className={styles.dot} aria-hidden="true" />
            {QUICK_FILTER_LABELS[filter]}
            {counts === undefined ? null : (
              <>
                {' '}
                <span className={styles.count}>{counts[filter]}</span>
              </>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}
