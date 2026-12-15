import { UserRound } from 'lucide-react';
import { memo } from 'react';
import { Link } from 'react-router';
import { getInitials } from '@/shared/lib';
import { DateChip } from '@/shared/ui';
import type { BoardCard } from '../api/board.schema';
import type { ApplicationStatus } from '../config/application-status';
import { getCardNextStep } from '../model/application-next-step';
import styles from './ApplicationCard.module.css';

export type ApplicationCardProps = {
  card: BoardCard;
  /** The stage the card is in. A rejected application shows its next step neutrally. */
  status: ApplicationStatus;
  /** The current time. Passed in so the next-step label is relative to it. */
  now: Date;
  /** The copy in the drag overlay: the accent border, the drag shadow and a tilt. */
  lifted?: boolean;
};

function contactsLabel(count: number): string {
  return count === 1 ? '1 contact' : `${count} contacts`;
}

/**
 * One application on the board. The whole card is a single link to the detail page, so its
 * accessible name is the company, role, next step and contact count.
 *
 * Memoized because a drag re-renders the board's card items, and the cards were over half of that
 * work (measured in phase 16.2). Keep the props stable: a new `now` renders every card again.
 */
export const ApplicationCard = memo(function ApplicationCard({
  card,
  status,
  now,
  lifted,
}: ApplicationCardProps) {
  const nextStep = getCardNextStep(card, status, now);

  return (
    <Link to={`/applications/${card.id}`} className={styles.link}>
      <div className={styles.card} data-lifted={lifted || undefined}>
        <div className={styles.top}>
          <span className={styles.avatar} aria-hidden="true">
            {getInitials(card.company)}
          </span>
          <div className={styles.text}>
            <div className={styles.company}>{card.company}</div>
            <div className={styles.role}>{card.role}</div>
          </div>
        </div>
        <div className={styles.bottom}>
          <DateChip tone={nextStep.tone} label={nextStep.label} />{' '}
          <span
            role="img"
            aria-label={contactsLabel(card.contactCount)}
            className={styles.contacts}
          >
            <UserRound size={14} strokeWidth={2} aria-hidden="true" />
            {card.contactCount}
          </span>
        </div>
      </div>
    </Link>
  );
});
