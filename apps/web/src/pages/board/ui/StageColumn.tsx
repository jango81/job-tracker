import { Plus } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import {
  APPLICATION_STATUS_LABELS,
  type ApplicationStatus,
  type BoardCard,
} from '@/entities/application';
import { VisuallyHidden } from '@/shared/ui';
import styles from './StageColumn.module.css';
import { StageCards } from './StageCards';
import { StageDot } from './StageDot';

export interface StageColumnProps {
  status: ApplicationStatus;
  /** The unfiltered number of applications in the stage. */
  count: number;
  /** The cards to show. A filter passes a shorter list; the count stays the same. */
  cards: readonly BoardCard[];
  /** The current time, for the next-step labels of the cards. */
  now: Date;
}

/**
 * One stage of the board: its name, the number of applications, a link to create an application
 * in this stage, and its cards. Each card is an `ApplicationCard` (a link to its detail page);
 * the sortable wrappers for drag and drop come with phase 16.
 */
export function StageColumn({ status, count, cards, now }: StageColumnProps) {
  const headingId = useId();
  const label = APPLICATION_STATUS_LABELS[status];

  return (
    <section aria-labelledby={headingId} className={styles.column}>
      <header className={styles.header}>
        <StageDot status={status} />
        <h2 id={headingId} className={styles.name}>
          {label}
        </h2>
        <span className={styles.count}>
          {count}
          {/* Read by screen readers after the number; the heading name does not include it. */}
          <VisuallyHidden>
            {count === 1 ? ' application' : ' applications'}
          </VisuallyHidden>
        </span>
        <Link
          to={`/applications/new?stage=${status}`}
          aria-label={`Add application to ${label}`}
          className={styles.add}
        >
          <Plus size={16} aria-hidden="true" />
        </Link>
      </header>
      <StageCards
        status={status}
        count={count}
        cards={cards}
        now={now}
        emptyHint="Drag a card here, or add one."
      />
    </section>
  );
}
