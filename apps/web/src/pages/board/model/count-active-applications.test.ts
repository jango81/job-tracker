import { describe, expect, it } from 'vitest';
import {
  buildBoard,
  buildBoardCard,
} from '../../../../test/msw/handlers/board';
import { countActiveApplications } from './count-active-applications';

describe('countActiveApplications', () => {
  it('counts every card except the rejected ones', () => {
    const board = buildBoard({
      wishlist: [buildBoardCard()],
      applied: [buildBoardCard(), buildBoardCard()],
      interview: [buildBoardCard()],
      rejected: [buildBoardCard(), buildBoardCard()],
    });

    expect(countActiveApplications(board)).toBe(4);
  });

  it('counts zero when the board has no columns', () => {
    expect(countActiveApplications({ columns: [] })).toBe(0);
  });

  it('counts zero when only rejected applications exist', () => {
    const board = buildBoard({ rejected: [buildBoardCard()] });

    expect(countActiveApplications(board)).toBe(0);
  });
});
