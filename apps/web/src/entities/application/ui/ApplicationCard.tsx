import { ArrowLeftRight, UserRound } from 'lucide-react';
import { memo, type SyntheticEvent } from 'react';
import { Link } from 'react-router';
import { DateChip } from '@/shared/ui';
import type { BoardCard } from '../api/board.schema';
import type { ApplicationStatus } from '../config/application-status';
import { getCardNextStep } from '../model/application-next-step';
import { CompanyAvatar } from './CompanyAvatar';
import styles from './ApplicationCard.module.css';

/** What the last move of a card left to show: its save is running, or it failed and was undone. */
export type CardMoveState = 'saving' | 'rolled-back';

export type ApplicationCardProps = {
  card: BoardCard;
  /** The stage the card is in. A rejected application shows its next step neutrally. */
  status: ApplicationStatus;
  /** The current time. Passed in so the next-step label is relative to it. */
  now: Date;
  /** The copy in the drag overlay: the accent border, the drag shadow and a tilt. */
  lifted?: boolean;
  /** Dims the card while a move of it is being saved; a red border for a moment after a failed one. */
  moveState?: CardMoveState;
  /** Opens the stage picker of the card. The `Move` button is the way to move a card without a drag. */
  onMoveClick: (id: string) => void;
};

function contactsLabel(count: number): string {
  return count === 1 ? '1 contact' : `${count} contacts`;
}

/**
 * Keeps a press on the `Move` button away from the drag listeners of the list item around the card,
 * so pressing the button never starts a drag.
 */
function keepPressOnButton(event: SyntheticEvent) {
  event.stopPropagation();
}

/**
 * One application on the board. The card is a link to the detail page, so its accessible name is the
 * company, role, next step and contact count. The `Move` button sits next to the link, not inside it,
 * so it is a second focusable element with its own name.
 *
 * Memoized because a drag re-renders the board's card items, and the cards were over half of that
 * work (measured in phase 16.2). Keep the props stable: a new `now` renders every card again.
 */
export const ApplicationCard = memo(function ApplicationCard({
  card,
  status,
  now,
  lifted,
  moveState,
  onMoveClick,
}: ApplicationCardProps) {
  const nextStep = getCardNextStep(card, status, now);

  return (
    <div
      className={styles.root}
      data-lifted={lifted || undefined}
      data-move-state={moveState}
    >
      <Link to={`/applications/${card.id}`} className={styles.link}>
        <div className={styles.card}>
          <div className={styles.top}>
            <CompanyAvatar
              company={card.company}
              logoUrl={card.logoUrl}
              className={styles.avatar}
            />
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
      <button
        type="button"
        className={styles.move}
        aria-label={`Move ${card.company} to another stage`}
        onMouseDown={keepPressOnButton}
        onTouchStart={keepPressOnButton}
        onClick={() => onMoveClick(card.id)}
      >
        <ArrowLeftRight size={16} aria-hidden="true" />
      </button>
    </div>
  );
});
