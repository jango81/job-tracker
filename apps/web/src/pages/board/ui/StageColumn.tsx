import { Plus } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import {
  APPLICATION_STATUS_LABELS,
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
}

/**
 * One stage of the board: its name, the number of applications, a link to create an application
 * in this stage, and its cards. The cards are a plain list until the card component (15.4) links
 * them to their detail page.
 */
export function StageColumn({ status, count, cards }: StageColumnProps) {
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
        <p className={styles.empty}>No applications in {label}</p>
      ) : null}
      {cards.length > 0 ? (
        <ul className={styles.cards}>
          {cards.map((card) => (
            <li key={card.id} className={styles.card}>
              <span className={styles.company}>{card.company}</span>
              <span className={styles.role}>{card.role}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
