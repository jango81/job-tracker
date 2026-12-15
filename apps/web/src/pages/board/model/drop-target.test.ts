import { describe, expect, it } from 'vitest';
import {
  buildBoard,
  buildBoardCard,
  type BoardFixture,
} from '../../../../test/msw/handlers/board';
import { getDropTarget, type StageCardIds } from './drop-target';

function stagesOf(board: BoardFixture): StageCardIds[] {
  return board.columns.map((column) => ({
    status: column.status,
    cardIds: column.cards.map((card) => card.id),
  }));
}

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
});
