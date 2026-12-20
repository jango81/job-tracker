import { SquarePlus } from 'lucide-react';
import { Fragment, type ReactNode, type Ref } from 'react';
import {
  APPLICATION_STATUS_LABELS,
  ApplicationCard,
  type ApplicationStatus,
  type BoardCard,
} from '@/entities/application';
import type { CardMoveStates } from '../model/use-move-application';
import styles from './StageCards.module.css';

export interface StageCardsProps {
  status: ApplicationStatus;
  /** The unfiltered number of applications in the stage. */
  count: number;
  /** The cards to show. A filter passes a shorter list; the count stays the same. */
  cards: readonly BoardCard[];
  /** The current time, for the next-step labels of the cards. */
  now: Date;
  /** What to show on the cards that are being saved or were just put back, by card id. */
  moveStates: CardMoveStates;
  /** Opens the stage picker of a card, from its `Move` button. */
  onMoveClick: (id: string) => void;
  /** The hint under the title of the empty panel, shown when the stage has no applications. */
  emptyHint: string;
  /** Mobile only: the line that names the other stages with matches, under "No matches". */
  matchesElsewhere?: string | null;
  /**
   * Renders the list item of one card. Without it the card is a plain list item; the desktop
   * board passes a sortable item so the cards can be dragged.
   */
  renderItem?: (card: BoardCard) => ReactNode;
  /** Gets the list of cards, which is the scroll area of the stage on desktop. */
  listRef?: Ref<HTMLUListElement>;
}

/**
 * The body of a stage: the empty panel when it has no applications, "No matches" when a filter
 * hides all of its cards, and otherwise the list of cards.
 */
export function StageCards({
  status,
  count,
  cards,
  now,
  moveStates,
  onMoveClick,
  emptyHint,
  matchesElsewhere = null,
  renderItem,
  listRef,
}: StageCardsProps) {
  const label = APPLICATION_STATUS_LABELS[status];

  return (
    <>
      {count === 0 ? (
        <div className={styles.empty}>
          <SquarePlus size={22} strokeWidth={1.8} aria-hidden="true" />
          <p className={styles.emptyTitle}>No applications in {label}</p>
          <p className={styles.emptyHint}>{emptyHint}</p>
        </div>
      ) : null}
      {count > 0 && cards.length === 0 ? (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>No matches</p>
          {matchesElsewhere !== null ? (
            <p className={styles.emptyHint}>{matchesElsewhere}</p>
          ) : null}
        </div>
      ) : null}
      {cards.length > 0 ? (
        <ul ref={listRef} className={styles.cards}>
          {cards.map((card) =>
            renderItem ? (
              <Fragment key={card.id}>{renderItem(card)}</Fragment>
            ) : (
              <li key={card.id} data-card-id={card.id}>
                <ApplicationCard
                  card={card}
                  status={status}
                  now={now}
                  moveState={moveStates.get(card.id)}
                  onMoveClick={onMoveClick}
                />
              </li>
            ),
          )}
        </ul>
      ) : null}
    </>
  );
}
