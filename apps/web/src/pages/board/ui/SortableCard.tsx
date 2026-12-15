import { useSortable } from '@dnd-kit/sortable';
import {
  ApplicationCard,
  type ApplicationStatus,
  type BoardCard,
} from '@/entities/application';
import styles from './SortableCard.module.css';

export interface SortableCardProps {
  card: BoardCard;
  /** The stage the card is in. */
  status: ApplicationStatus;
  /** The current time, for the next-step label of the card. */
  now: Date;
}

/**
 * A card that can be picked up by mouse or touch. The drag listeners and the node sit on the list
 * item, so the link stays a plain link and the only focusable element. The drag attributes of dnd
 * kit are left out: they describe a keyboard drag, which the board does not have.
 * During a drag inside the stage, the card slides to make room; the order in the DOM stays as it is.
 */
export function SortableCard({ card, status, now }: SortableCardProps) {
  const { listeners, setNodeRef, transform, transition } = useSortable({
    id: card.id,
  });

  return (
    <li
      ref={setNodeRef}
      {...listeners}
      className={styles.item}
      style={{
        transform: transform
          ? `translate3d(0, ${transform.y}px, 0)`
          : undefined,
        transition,
      }}
    >
      <ApplicationCard card={card} status={status} now={now} />
    </li>
  );
}
