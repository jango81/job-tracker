import { useDroppable } from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { Plus } from 'lucide-react';
import { useId, useMemo } from 'react';
import { Link } from 'react-router';
import {
  APPLICATION_STATUS_LABELS,
  type ApplicationStatus,
  type BoardCard,
} from '@/entities/application';
import { VisuallyHidden } from '@/shared/ui';
import { stageListId } from '../model/collision-detection';
import { isOverStage, type StageCardIds } from '../model/drop-target';
import type { CardMoveStates } from '../model/use-move-application';
import styles from './StageColumn.module.css';
import { SortableCard } from './SortableCard';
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
  /** What to show on the cards that are being saved or were just put back, by card id. */
  moveStates: CardMoveStates;
  /** Opens the stage picker of a card, from its `Move` button. */
  onMoveClick: (id: string) => void;
}

/**
 * One stage of the board: its name, the number of applications, a link to create an application
 * in this stage, and its cards. The stage is a drop target (its id is the status), and each card is
 * a sortable item, so a card can be dragged from one stage to another or within its own stage. The
 * stages are all as tall as the Stages region and each scrolls its own cards, so the space under the
 * last card is a drop target too.
 * Desktop only: the mobile stage tabs render the cards without drag and drop.
 */
export function StageColumn({
  status,
  count,
  cards,
  now,
  moveStates,
  onMoveClick,
}: StageColumnProps) {
  const headingId = useId();
  const label = APPLICATION_STATUS_LABELS[status];
  const { setNodeRef, over } = useDroppable({ id: status });
  // Never a drop target itself: the collision detection reads the visible part of the list from it.
  const { setNodeRef: setListRef } = useDroppable({ id: stageListId(status) });
  // dnd kit turns off the shift animation when the item list changes identity, and this component
  // re-renders on every pointer move over a new slot. The memo keeps the array the same between them.
  const itemIds = useMemo(() => cards.map((card) => card.id), [cards]);
  const stageIds = useMemo<StageCardIds>(
    () => ({ status, cardIds: itemIds }),
    [status, itemIds],
  );
  // The target is the stage that `over` lies in. The collision puts the card first, so the stage's own
  // droppable is not `over` while a card is; this reads `over` for the whole stage.
  const isTarget = over !== null && isOverStage(stageIds, String(over.id));

  return (
    <section
      ref={setNodeRef}
      aria-labelledby={headingId}
      className={styles.column}
      data-drop-target={isTarget || undefined}
    >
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
      <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
        <StageCards
          status={status}
          count={count}
          cards={cards}
          now={now}
          moveStates={moveStates}
          onMoveClick={onMoveClick}
          listRef={setListRef}
          emptyHint="Drag a card here, or add one."
          renderItem={(card) => (
            <SortableCard
              card={card}
              status={status}
              now={now}
              moveState={moveStates.get(card.id)}
              onMoveClick={onMoveClick}
            />
          )}
        />
      </SortableContext>
    </section>
  );
}
