import { describe, expect, it } from 'vitest';
import {
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import { menuSublabels } from './menu-counts';

describe('menuSublabels', () => {
  it('reads no applications and no contacts from an empty board', () => {
    expect(menuSublabels(buildBoard())).toEqual({
      board: 'No applications yet',
      contacts: 'No contacts yet',
    });
  });

  it('uses the singular for one application and one person', () => {
    const board = buildBoard({
      applied: [buildBoardCard({ contactCount: 1 })],
    });

    expect(menuSublabels(board)).toEqual({
      board: '1 application',
      contacts: '1 person',
    });
  });

  it('counts rejected applications and sums the contacts of every column', () => {
    const board = buildBoard({
      wishlist: [buildBoardCard({ contactCount: 2 })],
      interview: [buildBoardCard({ contactCount: 0 })],
      rejected: [buildBoardCard({ contactCount: 3 })],
    });

    expect(menuSublabels(board)).toEqual({
      board: '3 applications',
      contacts: '5 people',
    });
  });

  it('counts an application without contacts as an application only', () => {
    const board = buildBoard({ offer: [buildBoardCard({ contactCount: 0 })] });

    expect(menuSublabels(board)).toEqual({
      board: '1 application',
      contacts: 'No contacts yet',
    });
  });
});
