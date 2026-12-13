import { UserRound } from 'lucide-react';
import { Link } from 'react-router';
import {
  formatNextStepLabel,
  getInitials,
  getNextStepTone,
} from '@/shared/lib';
import { DateChip } from '@/shared/ui';
import type { BoardCard } from '../api/board.schema';
import styles from './ApplicationCard.module.css';

export type ApplicationCardProps = {
  card: BoardCard;
  /** The current time. Passed in so the next-step label is relative to it. */
  now: Date;
};

function contactsLabel(count: number): string {
  return count === 1 ? '1 contact' : `${count} contacts`;
}

/**
 * One application on the board. The whole card is a single link to the detail page, so its
 * accessible name is the company, role, next step and contact count.
 */
export function ApplicationCard({ card, now }: ApplicationCardProps) {
  const nextStepAt =
    card.nextStepAt === null ? null : new Date(card.nextStepAt);

  return (
    <Link to={`/applications/${card.id}`} className={styles.link}>
      <div className={styles.card}>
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
          <DateChip
            tone={getNextStepTone(nextStepAt, now)}
            label={formatNextStepLabel(nextStepAt, now)}
          />{' '}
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
}
