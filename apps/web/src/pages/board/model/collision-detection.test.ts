import type { Active, DroppableContainer } from '@dnd-kit/core';
import { describe, expect, it } from 'vitest';
import { createBoardCollisionDetection } from './collision-detection';

type Box = { left: number; top: number; width: number; height: number };
type CollisionArgs = Parameters<
  ReturnType<typeof createBoardCollisionDetection>
>[0];

const COLUMN_WIDTH = 240;

// Stage "applied" holds card A (top 40) and card B (top 100), each 50 px tall. Stage "screening" is
// empty space to the right. The Stages region covers both stages.
const boxes: Record<string, Box> = {
  'stages-region': { left: 0, top: 0, width: 600, height: 400 },
  applied: { left: 0, top: 0, width: COLUMN_WIDTH, height: 400 },
  screening: { left: 300, top: 0, width: COLUMN_WIDTH, height: 400 },
  'card-a': { left: 0, top: 40, width: COLUMN_WIDTH, height: 50 },
  'card-b': { left: 0, top: 100, width: COLUMN_WIDTH, height: 50 },
};

const detectCollisions = createBoardCollisionDetection([
  // card-c is on the board but has no rect yet.
  { status: 'applied', cardIds: ['card-a', 'card-b', 'card-c'] },
  { status: 'screening', cardIds: [] },
]);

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
  pointerCoordinates: { x: number; y: number },
  collisionRect: Box,
  activeId = 'card-x',
  rectOverrides: Record<string, Box> = {},
): string[] {
  const droppableRects = new Map(
    Object.entries({ ...boxes, ...rectOverrides }).map(([id, box]) => [
      id,
      { ...box, right: box.left + box.width, bottom: box.top + box.height },
    ]),
  );
  const args: CollisionArgs = {
    active: {
      id: activeId,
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
  return detectCollisions(args).map((collision) => String(collision.id));
}

const dragged: Box = { left: 0, top: 80, width: COLUMN_WIDTH, height: 50 };

describe('createBoardCollisionDetection', () => {
  it('puts the card under the pointer before its stage', () => {
    expect(detect({ x: 100, y: 65 }, dragged)).toEqual(['card-a', 'applied']);
  });

  it('returns only the stage when the pointer is in its empty space', () => {
    expect(detect({ x: 100, y: 300 }, dragged)).toEqual(['applied']);
  });

  it('returns nothing when the pointer is outside every droppable', () => {
    expect(detect({ x: 280, y: 380 }, dragged)).toEqual([]);
  });

  it('uses the pointer, even if the dragged rect would give another point', () => {
    expect(detect({ x: 100, y: 125 }, dragged)).toEqual(['card-b', 'applied']);
  });

  it('returns the card below a gap or the header of another stage', () => {
    expect(detect({ x: 100, y: 95 }, dragged)).toEqual(['card-b', 'applied']);
    expect(detect({ x: 100, y: 10 }, dragged)).toEqual(['card-a', 'applied']);
  });

  it('returns the last measured card below the cards of the own stage', () => {
    expect(detect({ x: 100, y: 300 }, dragged, 'card-a')).toEqual([
      'card-b',
      'applied',
    ]);
  });

  it('returns only the stage when the stage is empty', () => {
    expect(detect({ x: 400, y: 100 }, dragged)).toEqual(['screening']);
  });

  it('ignores the x position inside a stage, beside a narrower card', () => {
    const narrow: Record<string, Box> = {
      'card-a': { left: 20, top: 40, width: 200, height: 50 },
    };

    expect(detect({ x: 5, y: 65 }, dragged, 'card-x', narrow)).toEqual([
      'card-a',
      'applied',
    ]);
    expect(detect({ x: 220, y: 65 }, dragged, 'card-x', narrow)).toEqual([
      'card-a',
      'applied',
    ]);
  });

  it('points at the card the drag started from when the pointer is in its own gap', () => {
    expect(detect({ x: 100, y: 95 }, dragged, 'card-a')).toEqual([
      'card-a',
      'applied',
    ]);
  });

  it('returns nothing for a stage under the pointer that the Stages region does not cover', () => {
    // The stage is scrolled out of the region on the left: its rect has the pointer, the region not.
    const clipped: Record<string, Box> = {
      'stages-region': { left: 300, top: 0, width: 300, height: 400 },
    };
    expect(detect({ x: 100, y: 300 }, dragged, 'card-x', clipped)).toEqual([]);
    expect(detect({ x: 100, y: 65 }, dragged, 'card-x', clipped)).toEqual([]);
  });

  it('gives no card when the cards have scrolled above the pointer', () => {
    // The same detector, called after a scroll: no card is below the pointer any more.
    const scrolled: Record<string, Box> = {
      'card-a': { left: 0, top: -200, width: COLUMN_WIDTH, height: 50 },
      'card-b': { left: 0, top: -140, width: COLUMN_WIDTH, height: 50 },
    };
    expect(detect({ x: 100, y: 65 }, dragged, 'card-x', scrolled)).toEqual([
      'applied',
    ]);
  });

  describe('in a stage that scrolled its cards', () => {
    // The list shows y = 40 to 200. Card A is scrolled up, under the stage header, and card B is the
    // first one on screen. Card C lies below the list.
    const scrolled: Record<string, Box> = {
      'applied-cards': { left: 0, top: 40, width: COLUMN_WIDTH, height: 160 },
      'card-a': { left: 0, top: -20, width: COLUMN_WIDTH, height: 50 },
      'card-b': { left: 0, top: 40, width: COLUMN_WIDTH, height: 150 },
      'card-c': { left: 0, top: 195, width: COLUMN_WIDTH, height: 50 },
    };

    it('returns the first card on screen over the header, not a card scrolled under it', () => {
      expect(detect({ x: 100, y: 10 }, dragged, 'card-x', scrolled)).toEqual([
        'card-b',
        'applied',
      ]);
    });

    it('returns the last card on screen below the list, not the end of the stage', () => {
      expect(detect({ x: 100, y: 390 }, dragged, 'card-x', scrolled)).toEqual([
        'card-c',
        'applied',
      ]);
    });
  });
});
