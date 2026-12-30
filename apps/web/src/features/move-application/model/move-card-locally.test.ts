import { describe, expect, it } from 'vitest';
import type { ApplicationStatus, Board } from '@/entities/application';
import {
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import { moveCardLocally } from './move-card-locally';

const a = buildBoardCard({ company: 'a' });
const b = buildBoardCard({ company: 'b' });
const c = buildBoardCard({ company: 'c' });
const x = buildBoardCard({ company: 'x' });
const y = buildBoardCard({ company: 'y' });

// Applied holds a, b and c; Screening holds x and y; the other stages are empty.
function sampleBoard(): Board {
  return buildBoard({ applied: [a, b, c], screening: [x, y] });
}

/** The companies of one stage, in order. */
function companies(board: Board, status: ApplicationStatus): string[] {
  const column = board.columns.find((candidate) => candidate.status === status);
  return column?.cards.map((card) => card.company) ?? [];
}

describe('moveCardLocally', () => {
  it.each([
    ['down', a, 1, ['b', 'a', 'c']],
    ['to the end', a, 2, ['b', 'c', 'a']],
    ['up', c, 0, ['c', 'a', 'b']],
    ['past the end, which puts it last', a, 99, ['b', 'c', 'a']],
    ['to its own position, which keeps the order', b, 1, ['a', 'b', 'c']],
  ])('moves a card inside its stage %s', (_name, card, position, expected) => {
    const moved = moveCardLocally(sampleBoard(), card.id, {
      status: 'applied',
      position,
    });

    expect(companies(moved, 'applied')).toEqual(expected);
  });

  it.each([
    ['the start', 0, ['a', 'x', 'y']],
    ['the middle', 1, ['x', 'a', 'y']],
    ['the end', 2, ['x', 'y', 'a']],
    ['the end for a position past it', 99, ['x', 'y', 'a']],
  ])('moves a card to %s of another stage', (_name, position, expected) => {
    const moved = moveCardLocally(sampleBoard(), a.id, {
      status: 'screening',
      position,
    });

    expect(companies(moved, 'screening')).toEqual(expected);
    expect(companies(moved, 'applied')).toEqual(['b', 'c']);
  });

  it('moves a card to an empty stage', () => {
    const moved = moveCardLocally(sampleBoard(), b.id, {
      status: 'offer',
      position: 0,
    });

    expect(companies(moved, 'offer')).toEqual(['b']);
    expect(companies(moved, 'applied')).toEqual(['a', 'c']);
  });

  it('moves the card with its logo key', () => {
    const logoKey = '0123456789abcdef'.repeat(4);
    const board = buildBoard({ applied: [{ ...a, logoKey }] });

    const moved = moveCardLocally(board, a.id, {
      status: 'offer',
      position: 0,
    });

    expect(
      moved.columns.find((column) => column.status === 'offer')?.cards,
    ).toEqual([{ ...a, logoKey }]);
  });

  it('keeps the stages it does not touch and leaves the input unchanged', () => {
    const board = sampleBoard();

    const moved = moveCardLocally(board, a.id, {
      status: 'screening',
      position: 0,
    });

    expect(board).toEqual(sampleBoard());
    moved.columns.forEach((column, index) => {
      const touched = ['applied', 'screening'].includes(column.status);
      expect(column === board.columns[index]).toBe(!touched);
    });
  });

  it('returns the same board for a card that is not on it', () => {
    const board = sampleBoard();

    expect(
      moveCardLocally(board, 'unknown', { status: 'applied', position: 0 }),
    ).toBe(board);
  });
});
