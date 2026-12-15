import { type CollisionDetection, pointerWithin } from '@dnd-kit/core';
import {
  type CardSpan,
  getCardIdAtY,
  isApplicationStatus,
  type StageCardIds,
} from './drop-target';

/**
 * Finds the stage under the pointer, and in it the card whose slot the pointer is at. That card is
 * the first collision, so `over.id` alone decides the slot: the announcements, the cards that make
 * room and the drop cannot disagree. The stage comes first only for the end slot of another stage.
 */
export function createBoardCollisionDetection(
  stages: readonly StageCardIds[],
): CollisionDetection {
  return (args) => {
    const stageHit = pointerWithin(args).find(({ id }) =>
      isApplicationStatus(id),
    );
    const stage = stages.find(({ status }) => status === stageHit?.id);
    if (!stageHit || !stage || !args.pointerCoordinates) return [];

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
