import { describe, expect, it } from 'vitest';
import { isApplicationStatus } from '@/entities/application';
import {
  buildBoard,
  buildBoardCard,
  type BoardFixture,
} from '../../../../test/msw/handlers/board';
import { STAGES_REGION_ID } from './collision-detection';
import {
  getCardIdAtY,
  getDropTarget,
  isOverStage,
  type StageCardIds,
} from './drop-target';

describe('isOverStage', () => {
  const [a1, a2] = [buildBoardCard(), buildBoardCard()];
  const o1 = buildBoardCard();
  const applied: StageCardIds = {
    status: 'applied',
    cardIds: [a1.id, a2.id],
  };
  const offer: StageCardIds = { status: 'offer', cardIds: [o1.id] };

  it('is true for the id of the stage', () => {
    expect(isOverStage(applied, 'applied')).toBe(true);
  });

  it('is true for a card of the stage', () => {
    expect(isOverStage(applied, a2.id)).toBe(true);
  });

  it('is false for a card of another stage', () => {
    expect(isOverStage(applied, o1.id)).toBe(false);
  });

  it('is false for an unknown id and for the Stages region', () => {
    expect(isOverStage(applied, 'unknown-card')).toBe(false);
    expect(isOverStage(applied, STAGES_REGION_ID)).toBe(false);
    expect(isOverStage(offer, 'applied')).toBe(false);
  });
});

function stagesOf(board: BoardFixture): StageCardIds[] {
  return board.columns.map((column) => ({
    status: column.status,
    cardIds: column.cards.map((card) => card.id),
  }));
}

describe('getCardIdAtY', () => {
  // Gaps at 90-100 and 150-160; C is taller than the others.
  const cards = [
    { id: 'a', top: 40, bottom: 90 },
    { id: 'b', top: 100, bottom: 150 },
    { id: 'c', top: 160, bottom: 240 },
  ];

  it.each([
    { where: 'above the first card', y: 20, expected: 'a' },
    { where: 'on a card', y: 140, expected: 'b' },
    { where: 'in a gap', y: 95, expected: 'b' },
    { where: 'on the upper half of the last card', y: 190, expected: 'c' },
    {
      where: 'exactly on the midpoint of the last card',
      y: 200,
      expected: 'c',
    },
    { where: 'on the lower half of the last card', y: 210, expected: null },
    { where: 'below the last card', y: 300, expected: null },
  ])('gives $expected $where of another stage', ({ y, expected }) => {
    expect(getCardIdAtY(cards, 'x', y)).toBe(expected);
  });

  it.each([
    { where: 'above its midpoint', y: 20, expected: 'only' },
    { where: 'exactly on its midpoint', y: 65, expected: 'only' },
    { where: 'below its midpoint', y: 70, expected: null },
    { where: 'far below', y: 300, expected: null },
  ])(
    'gives $expected to another stage with one card, $where',
    ({ y, expected }) => {
      const only = [{ id: 'only', top: 40, bottom: 90 }];

      expect(getCardIdAtY(only, 'x', y)).toBe(expected);
    },
  );

  it.each([
    { where: 'above it', y: 20 },
    { where: 'on it', y: 70 },
    { where: 'far below it', y: 300 },
  ])('keeps the only card of its own stage, $where', ({ y }) => {
    const only = [{ id: 'only', top: 40, bottom: 90 }];

    expect(getCardIdAtY(only, 'only', y)).toBe('only');
  });

  it.each([
    { where: 'above the first card', active: 'b', y: 20, expected: 'a' },
    { where: 'on a card', active: 'a', y: 120, expected: 'b' },
    { where: 'in the gap above itself', active: 'b', y: 95, expected: 'b' },
    { where: 'in the gap below itself', active: 'b', y: 155, expected: 'b' },
    { where: 'in a gap further down', active: 'a', y: 155, expected: 'b' },
    { where: 'in a gap further up', active: 'c', y: 95, expected: 'b' },
    {
      where: 'on the lower half of the last',
      active: 'a',
      y: 230,
      expected: 'c',
    },
    { where: 'below the last card', active: 'a', y: 300, expected: 'c' },
  ])(
    'gives $expected to $active $where of its own stage',
    ({ active, y, expected }) => {
      expect(getCardIdAtY(cards, active, y)).toBe(expected);
    },
  );

  it('gives the end slot of a stage without cards', () => {
    expect(getCardIdAtY([], 'x', 100)).toBeNull();
  });
});

describe('getDropTarget', () => {
  const [a1, a2, a3] = [buildBoardCard(), buildBoardCard(), buildBoardCard()];
  const [s1, s2] = [buildBoardCard(), buildBoardCard()];
  const stages = stagesOf(
    buildBoard({
      applied: [a1, a2, a3],
      screening: [s1, s2],
    }),
  );

  it('returns the index of the card under the pointer in the same stage, out of the stage size', () => {
    expect(getDropTarget(stages, a1.id, a3.id)).toEqual({
      status: 'applied',
      index: 2,
      total: 3,
    });
  });

  it('returns the card own slot when the card is over itself', () => {
    expect(getDropTarget(stages, a2.id, a2.id)).toEqual({
      status: 'applied',
      index: 1,
      total: 3,
    });
  });

  it('inserts before the card under the pointer in another stage, with one extra slot', () => {
    expect(getDropTarget(stages, a1.id, s2.id)).toEqual({
      status: 'screening',
      index: 1,
      total: 3,
    });
  });

  it('puts the card at the end of another stage when it is over the stage itself', () => {
    expect(getDropTarget(stages, a1.id, 'screening')).toEqual({
      status: 'screening',
      index: 2,
      total: 3,
    });
  });

  it('puts the card in slot 0 of an empty stage', () => {
    expect(getDropTarget(stages, a1.id, 'interview')).toEqual({
      status: 'interview',
      index: 0,
      total: 1,
    });
  });

  it('keeps the card in its own slot when it is over its own stage itself', () => {
    expect(getDropTarget(stages, a2.id, 'applied')).toEqual({
      status: 'applied',
      index: 1,
      total: 3,
    });
  });

  it('counts only the visible cards it is given', () => {
    // a2 is filtered out of the board, so it does not take a slot.
    const visible = stagesOf(
      buildBoard({ applied: [a1, a3], screening: [s1] }),
    );

    expect(getDropTarget(visible, a1.id, a3.id)).toEqual({
      status: 'applied',
      index: 1,
      total: 2,
    });
  });

  it('returns null when the dragged card is not on the board', () => {
    expect(getDropTarget(stages, 'unknown-card', a1.id)).toBeNull();
  });

  it('returns null when the drop id is not on the board', () => {
    expect(getDropTarget(stages, a1.id, 'unknown-card')).toBeNull();
  });

  it('returns null for the Stages region, which is never a stage or a card', () => {
    expect(getDropTarget(stages, a1.id, STAGES_REGION_ID)).toBeNull();
    expect(isApplicationStatus(STAGES_REGION_ID)).toBe(false);
  });
});
