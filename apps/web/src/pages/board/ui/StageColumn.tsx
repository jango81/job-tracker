import { Plus, SquarePlus } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import {
  APPLICATION_STATUS_LABELS,
  ApplicationCard,
  type ApplicationStatus,
  type BoardCard,
} from '@/entities/application';
import styles from './StageColumn.module.css';

export interface StageColumnProps {
  status: ApplicationStatus;
  /** The unfiltered number of applications in the stage. */
  count: number;
  /** The cards to show. Filtering (15.5) passes a shorter list; the count stays the same. */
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
        <span className={styles.dot} data-status={status} aria-hidden="true" />
        <h2 id={headingId} className={styles.name}>
          {label}
        </h2>
        <span className={styles.count}>
          {count}
          <span className={styles.visuallyHidden}>
            {count === 1 ? ' application' : ' applications'}
          </span>
        </span>
        <Link
          to={`/applications/new?stage=${status}`}
          aria-label={`Add application to ${label}`}
          className={styles.add}
        >
          <Plus size={16} aria-hidden="true" />
        </Link>
      </header>
      {count === 0 ? (
        <div className={styles.empty}>
          <SquarePlus size={22} strokeWidth={1.8} aria-hidden="true" />
          <p className={styles.emptyTitle}>No applications in {label}</p>
          <p className={styles.emptyHint}>Drag a card here, or add one.</p>
        </div>
      ) : null}
      {cards.length > 0 ? (
        <ul className={styles.cards}>
          {cards.map((card) => (
            <li key={card.id}>
              <ApplicationCard card={card} status={status} now={now} />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
