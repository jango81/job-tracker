import type { Active, DroppableContainer } from '@dnd-kit/core';
import { describe, expect, it } from 'vitest';
import { boardCollisionDetection, topCentrePoint } from './collision-detection';

type Box = { left: number; top: number; width: number; height: number };
type CollisionArgs = Parameters<typeof boardCollisionDetection>[0];

const COLUMN_WIDTH = 240;

// Stage "applied" holds card A (top 40) and card B (top 100), each 50 px tall. Stage "screening" is
// empty space to the right.
const boxes: Record<string, Box> = {
  applied: { left: 0, top: 0, width: COLUMN_WIDTH, height: 400 },
  screening: { left: 300, top: 0, width: COLUMN_WIDTH, height: 400 },
  'card-a': { left: 0, top: 40, width: COLUMN_WIDTH, height: 50 },
  'card-b': { left: 0, top: 100, width: COLUMN_WIDTH, height: 50 },
};

function container(id: string): DroppableContainer {
  return {
    id,
    key: id,
    data: { current: undefined },
    disabled: false,
    node: { current: null },
    rect: { current: null },
  };
}

function detect(
  pointerCoordinates: { x: number; y: number } | null,
  collisionRect: Box,
): string[] {
  const droppableRects = new Map(
    Object.entries(boxes).map(([id, box]) => [
      id,
      { ...box, right: box.left + box.width, bottom: box.top + box.height },
    ]),
  );
  const args: CollisionArgs = {
    active: {
      id: 'card-x',
      data: { current: undefined },
      rect: { current: { initial: null, translated: null } },
    } satisfies Active,
    collisionRect: {
      ...collisionRect,
      right: collisionRect.left + collisionRect.width,
      bottom: collisionRect.top + collisionRect.height,
    },
    droppableRects,
    droppableContainers: Object.keys(boxes).map(container),
    pointerCoordinates,
  };
  return boardCollisionDetection(args).map((collision) => String(collision.id));
}

const dragged: Box = { left: 0, top: 80, width: COLUMN_WIDTH, height: 50 };

describe('topCentrePoint', () => {
  it('is the centre of the top edge, 1 px inside', () => {
    expect(
      topCentrePoint({ left: 10, top: 20, width: 200, height: 50 }),
    ).toEqual({
      x: 110,
      y: 21,
    });
  });
});

describe('boardCollisionDetection', () => {
  it('puts the card under the pointer before its stage', () => {
    expect(detect({ x: 100, y: 65 }, dragged)).toEqual(['card-a', 'applied']);
  });

  it('returns only the stage when the pointer is in its empty space', () => {
    expect(detect({ x: 100, y: 300 }, dragged)).toEqual(['applied']);
  });

  it('returns nothing when the pointer is outside every droppable', () => {
    expect(detect({ x: 280, y: 380 }, dragged)).toEqual([]);
  });

  it('judges a keyboard drag by the top centre of the dragged rect, not its centre', () => {
    // The top edge at y = 80 puts the point at y = 81, inside card A (40 to 90). The centre of the
    // rect (y = 105) is inside card B; the keyboard must not use it.
    expect(detect(null, dragged)).toEqual(['card-a', 'applied']);
  });

  it('uses the pointer when there is one, even if the rect would give another point', () => {
    expect(detect({ x: 100, y: 125 }, dragged)).toEqual(['card-b', 'applied']);
  });
});
