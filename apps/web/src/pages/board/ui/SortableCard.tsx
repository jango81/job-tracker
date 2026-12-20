import { useSortable } from '@dnd-kit/sortable';
import {
  ApplicationCard,
  type ApplicationStatus,
  type BoardCard,
  type CardMoveState,
} from '@/entities/application';
import styles from './SortableCard.module.css';

export interface SortableCardProps {
  card: BoardCard;
  /** The stage the card is in. */
  status: ApplicationStatus;
  /** The current time, for the next-step label of the card. */
  now: Date;
  /** Set while a move of the card is being saved, and for a moment after a failed one. */
  moveState?: CardMoveState;
  /** Opens the stage picker of the card, from its `Move` button. */
  onMoveClick: (id: string) => void;
}

/**
 * A card that can be picked up by mouse or touch. The drag listeners and the node sit on the list
 * item. The card link and the `Move` button are its focusable elements; a press on the button does
 * not start a drag. The drag attributes of dnd kit are left out: they describe a keyboard drag, which
 * the board does not have.
 *
 * While a card is dragged, its list item is invisible and only the copy in the overlay shows. Over
 * its own stage, the other cards slide to open a gap at the drop slot. Anywhere else, the cards
 * below it slide up to close the gap. In a stage the dragged card did not come from, the card at the
 * drop slot draws an insertion line and nothing moves. The order in the DOM stays as it is.
 */
export function SortableCard({
  card,
  status,
  now,
  moveState,
  onMoveClick,
}: SortableCardProps) {
  const {
    active,
    activeIndex,
    index,
    isDragging,
    items,
    listeners,
    over,
    overIndex,
    setNodeRef,
    transform,
    transition,
  } = useSortable({ id: card.id });

  // dnd kit gives no transform while the dragged card is outside the stage it came from.
  const draggedHeight = active?.rect.current.initial?.height;
  const closesGap =
    activeIndex !== -1 && overIndex === -1 && index > activeIndex;

  // The line where the dragged card would land in another stage: before this card when the pointer
  // is over it, after the last card when the pointer is over the end slot of the stage. Not in the
  // stage the card came from, where the gap already shows the slot.
  const otherStage = active !== null && activeIndex === -1;
  const overId = over === null ? null : String(over.id);
  let insert: 'before' | 'after' | undefined;
  if (otherStage) {
    if (overId === card.id) insert = 'before';
    else if (overId === status && index === items.length - 1) insert = 'after';
  }

  let offsetY: string | undefined;
  if (transform) {
    offsetY = `${transform.y}px`;
  } else if (closesGap && draggedHeight !== undefined) {
    offsetY = `calc(-${draggedHeight}px - var(--card-gap))`;
  }

  return (
    <li
      ref={setNodeRef}
      {...listeners}
      data-card-id={card.id}
      className={styles.item}
      data-dragging={isDragging || undefined}
      data-insert={insert}
      style={{
        transform:
          offsetY === undefined ? undefined : `translate3d(0, ${offsetY}, 0)`,
        transition,
      }}
    >
      <ApplicationCard
        card={card}
        status={status}
        now={now}
        moveState={moveState}
        onMoveClick={onMoveClick}
      />
    </li>
  );
}
