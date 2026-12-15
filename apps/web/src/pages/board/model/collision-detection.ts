import { type CollisionDetection, pointerWithin } from '@dnd-kit/core';
import { isApplicationStatus } from './drop-target';

/**
 * The droppables under the pointer. A card wins over the stage it sits in, so the card is the first
 * collision and the one a drop lands on.
 */
export const boardCollisionDetection: CollisionDetection = (args) => {
  return [...pointerWithin(args)].sort(
    (a, b) =>
      Number(isApplicationStatus(a.id)) - Number(isApplicationStatus(b.id)),
  );
};
