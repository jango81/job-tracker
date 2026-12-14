import type { Ref } from 'react';
import type { BoardFilter } from '../model/filter-board';
import styles from './NextStepFilter.module.css';

export interface NextStepFilterProps {
  filter: BoardFilter;
  /** The unfiltered number for each chip. */
  counts: Record<BoardFilter, number>;
  /** Called with the filter to show. Pressing the active chip asks for `all`. */
  onSelect: (filter: BoardFilter) => void;
  /** Lets the page move focus to the All chip, for example after "Clear filters". */
  allRef?: Ref<HTMLButtonElement>;
}

const CHIPS: readonly {
  filter: BoardFilter;
  label: string;
  dot: 'muted' | 'danger' | 'warn';
}[] = [
  { filter: 'all', label: 'All', dot: 'muted' },
  { filter: 'overdue', label: 'Overdue', dot: 'danger' },
  { filter: 'soon', label: 'Due in 2 days', dot: 'warn' },
];

/**
 * The filter chips of the board. Each chip is a toggle button, and its name includes the count so
 * a screen reader hears "Overdue 2 applications".
 */
export function NextStepFilter({
  filter,
  counts,
  onSelect,
  allRef,
}: NextStepFilterProps) {
  return (
    <div role="group" aria-label="Filter by next step" className={styles.group}>
      {CHIPS.map((chip) => {
        const active = filter === chip.filter;
        const count = counts[chip.filter];
        return (
          <button
            key={chip.filter}
            ref={chip.filter === 'all' ? allRef : undefined}
            type="button"
            aria-pressed={active}
            aria-label={`${chip.label} ${count} ${count === 1 ? 'application' : 'applications'}`}
            className={styles.chip}
            onClick={() =>
              onSelect(active && chip.filter !== 'all' ? 'all' : chip.filter)
            }
          >
            <span
              className={styles.dot}
              data-tone={chip.dot}
              aria-hidden="true"
            />
            {chip.label}
            <span className={styles.count} aria-hidden="true">
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
