import { describe, expect, it } from 'vitest';
import {
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import type { Board } from '@/entities/application';
import type { CardMove } from '@/features/move-application';
import { getCardMove, getMoveToStageEnd } from './card-move';
import type { StageCardIds } from './drop-target';

// Applied holds a, b and c; h1, h2 and h3 are hidden by a filter. Screening has two cards, both
// hidden. Wishlist holds x, which the tests drop from another stage. Interview is empty.
const full: StageCardIds[] = [
  { status: 'wishlist', cardIds: ['x'] },
  { status: 'applied', cardIds: ['a', 'h1', 'b', 'h2', 'c', 'h3'] },
  { status: 'screening', cardIds: ['s1', 's2'] },
  { status: 'interview', cardIds: [] },
];

// What the user sees: the cards that pass the filter.
const visible: StageCardIds[] = [
  { status: 'wishlist', cardIds: ['x'] },
  { status: 'applied', cardIds: ['a', 'b', 'c'] },
  { status: 'screening', cardIds: [] },
  { status: 'interview', cardIds: [] },
];

/** The cards of the target stage after the move, as the API would leave them. */
function targetCardsAfter(
  stages: readonly StageCardIds[],
  activeId: string,
  move: CardMove,
): readonly string[] {
  const withoutCard = stages.map((stage) => ({
    ...stage,
    cardIds: stage.cardIds.filter((id) => id !== activeId),
  }));
  const target = withoutCard.find((stage) => stage.status === move.status);
  if (!target) throw new Error(`no stage ${move.status} in the test board`);
  return [
    ...target.cardIds.slice(0, move.position),
    activeId,
    ...target.cardIds.slice(move.position),
  ];
}

describe('getCardMove on a filtered board', () => {
  it('moves a card down to the slot of the card it is over', () => {
    const move = getCardMove(visible, full, 'a', {
      status: 'applied',
      index: 1,
      total: 3,
    });

    expect(move).toEqual({ status: 'applied', position: 2 });
    expect(targetCardsAfter(full, 'a', move!)).toEqual([
      'h1',
      'b',
      'a',
      'h2',
      'c',
      'h3',
    ]);
  });

  it('moves a card up to the slot of the card it is over', () => {
    const move = getCardMove(visible, full, 'c', {
      status: 'applied',
      index: 1,
      total: 3,
    });

    expect(move).toEqual({ status: 'applied', position: 2 });
    expect(targetCardsAfter(full, 'c', move!)).toEqual([
      'a',
      'h1',
      'c',
      'b',
      'h2',
      'h3',
    ]);
  });

  it('moves a card to the last visible slot, with the hidden cards below it staying below', () => {
    const move = getCardMove(visible, full, 'a', {
      status: 'applied',
      index: 2,
      total: 3,
    });

    expect(move).toEqual({ status: 'applied', position: 4 });
    expect(targetCardsAfter(full, 'a', move!)).toEqual([
      'h1',
      'b',
      'h2',
      'c',
      'a',
      'h3',
    ]);
  });

  it('puts a card from another stage before the card it is over', () => {
    const move = getCardMove(visible, full, 'x', {
      status: 'applied',
      index: 1,
      total: 4,
    });

    expect(move).toEqual({ status: 'applied', position: 2 });
    expect(targetCardsAfter(full, 'x', move!)).toEqual([
      'a',
      'h1',
      'x',
      'b',
      'h2',
      'c',
      'h3',
    ]);
  });

  it('puts a card from another stage at the end of the full stage, below the hidden cards', () => {
    const move = getCardMove(visible, full, 'x', {
      status: 'applied',
      index: 3,
      total: 4,
    });

    expect(move).toEqual({ status: 'applied', position: 6 });
    expect(targetCardsAfter(full, 'x', move!)).toEqual([
      'a',
      'h1',
      'b',
      'h2',
      'c',
      'h3',
      'x',
    ]);
  });

  it('puts a card into a stage whose cards are all hidden after the hidden cards', () => {
    const move = getCardMove(visible, full, 'x', {
      status: 'screening',
      index: 0,
      total: 1,
    });

    expect(move).toEqual({ status: 'screening', position: 2 });
  });

  it('puts a card into an empty stage at position 0', () => {
    const move = getCardMove(visible, full, 'x', {
      status: 'interview',
      index: 0,
      total: 1,
    });

    expect(move).toEqual({ status: 'interview', position: 0 });
  });

  it('gives no move when the card is dropped on its own slot', () => {
    const move = getCardMove(visible, full, 'a', {
      status: 'applied',
      index: 0,
      total: 3,
    });

    expect(move).toBeNull();
  });

  it('gives no move when the target stage is not on the board', () => {
    const move = getCardMove(visible, full, 'x', {
      status: 'offer',
      index: 0,
      total: 1,
    });

    expect(move).toBeNull();
  });

  it('gives no move when the slot card is visible but missing from the full board', () => {
    const inconsistent: StageCardIds[] = [
      { status: 'applied', cardIds: ['a', 'z'] },
    ];

    const move = getCardMove(inconsistent, full, 'x', {
      status: 'applied',
      index: 1,
      total: 3,
    });

    expect(move).toBeNull();
  });
});

describe('getMoveToStageEnd', () => {
  const acme = buildBoardCard({ company: 'Acme Corp' });
  const lumo = buildBoardCard({ company: 'Lumo Health' });
  const orbit = buildBoardCard({ company: 'Orbit Tech' });

  it('puts the card at the end of another stage, after its cards', () => {
    const board = buildBoard({
      applied: [acme, lumo],
      interview: [orbit],
    });

    expect(getMoveToStageEnd(board, acme.id, 'interview')).toEqual({
      status: 'interview',
      position: 1,
    });
  });

  it('puts the card at position 0 of an empty stage', () => {
    const board = buildBoard({ applied: [acme] });

    expect(getMoveToStageEnd(board, acme.id, 'offer')).toEqual({
      status: 'offer',
      position: 0,
    });
  });

  it('gives no move when the card is already in that stage', () => {
    const board = buildBoard({ applied: [acme, lumo] });

    expect(getMoveToStageEnd(board, acme.id, 'applied')).toBeNull();
  });

  it('gives no move when the card is not on the board', () => {
    const board = buildBoard({ applied: [acme] });

    expect(getMoveToStageEnd(board, 'unknown-card', 'interview')).toBeNull();
  });

  it('gives no move when the target stage is not on the board', () => {
    const board: Board = {
      columns: [{ status: 'applied', cards: [acme] }],
    };

    expect(getMoveToStageEnd(board, acme.id, 'interview')).toBeNull();
  });
});
