import type { ApplicationStatus } from '@/entities/application';
import type { DropTarget, StageCardIds } from './drop-target';

/** Where a card goes on the full board: its stage and its final zero-based index in that stage. */
export interface CardMove {
  status: ApplicationStatus;
  position: number;
}

/**
 * The move that a drop makes on the full board, with the final `position` that the API takes
 * (`PATCH /applications/:id/move`, as in `BoardPositionService.moveCard`).
 *
 * `visible` and `full` are the stages with the cards that pass the filters and with all cards.
 * The slot is the visible card at `target.index`. A drop on that card takes its real index in
 * `full`, so hidden cards keep their place. The end slot of another stage (no visible card there)
 * takes the size of the full stage, so the card lands after its hidden cards too.
 *
 * `target`, `visible` and `full` must come from the same board snapshot: an index from an older board
 * can point at another slot.
 *
 * Returns `null` when the drop leaves the card where it is, or when the stage or the slot card is
 * not on the full board. Nothing calls this yet: the board sends the move in phase 16.4.
 */
export function getCardMove(
  visible: readonly StageCardIds[],
  full: readonly StageCardIds[],
  activeId: string,
  target: DropTarget,
): CardMove | null {
  const fullStage = full.find((stage) => stage.status === target.status);
  if (!fullStage) return null;

  const visibleStage = visible.find((stage) => stage.status === target.status);
  const slotCardId = visibleStage?.cardIds[target.index];
  if (slotCardId === activeId) return null;
  if (slotCardId === undefined) {
    return { status: target.status, position: fullStage.cardIds.length };
  }

  const position = fullStage.cardIds.indexOf(slotCardId);
  return position === -1 ? null : { status: target.status, position };
}
