import { type CollisionDetection, pointerWithin } from '@dnd-kit/core';
import {
  type CardSpan,
  getCardIdAtY,
  isApplicationStatus,
  type StageCardIds,
} from './drop-target';

/** The droppable of the Stages region. It is never a collision: it only says that the pointer is in it. */
export const STAGES_REGION_ID = 'stages-region';

/**
 * Finds the stage under the pointer, and in it the card whose slot the pointer is at. That card is
 * the first collision, so `over.id` alone decides the slot: the announcements, the cards that make
 * room and the drop cannot disagree. The stage comes first only for the end slot of another stage.
 *
 * The Stages region clips its stages (it scrolls sideways), so a stage whose rect has the pointer
 * but which lies outside the region is not a drop target. Without the pointer in the region there
 * is no collision at all.
 */
export function createBoardCollisionDetection(
  stages: readonly StageCardIds[],
): CollisionDetection {
  return (args) => {
    if (!args.pointerCoordinates) return [];
    const hits = pointerWithin(args);
    if (!hits.some(({ id }) => id === STAGES_REGION_ID)) return [];

    const stageHit = hits.find(({ id }) => isApplicationStatus(id));
    const stage = stages.find(({ status }) => status === stageHit?.id);
    if (!stageHit || !stage) return [];

    const spans = stage.cardIds.flatMap((id): CardSpan[] => {
      const rect = args.droppableRects.get(id);
      return rect ? [{ id, top: rect.top, bottom: rect.bottom }] : [];
    });
    const cardId = getCardIdAtY(
      spans,
      String(args.active.id),
      args.pointerCoordinates.y,
    );
    return cardId === null ? [stageHit] : [{ id: cardId }, stageHit];
  };
}
