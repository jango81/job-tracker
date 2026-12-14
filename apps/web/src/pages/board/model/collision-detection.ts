import { type CollisionDetection, pointerWithin } from '@dnd-kit/core';
import { isApplicationStatus } from './drop-target';

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/**
 * The point a keyboard drag is judged by: the top centre of the dragged card, 1 px inside its top
 * edge. A keyboard drag has no pointer, so this point stands in for it.
 */
export function topCentrePoint(box: Box): Point {
  return { x: box.left + box.width / 2, y: box.top + 1 };
}

/**
 * The droppables under the pointer, or under the keyboard point for a keyboard drag. A card wins
 * over the stage it sits in, so the card is the first collision and the one a drop lands on.
 */
export const boardCollisionDetection: CollisionDetection = (args) => {
  const point = args.pointerCoordinates ?? topCentrePoint(args.collisionRect);
  const hits = pointerWithin({ ...args, pointerCoordinates: point });

  return [...hits].sort(
    (a, b) =>
      Number(isApplicationStatus(a.id)) - Number(isApplicationStatus(b.id)),
  );
};
