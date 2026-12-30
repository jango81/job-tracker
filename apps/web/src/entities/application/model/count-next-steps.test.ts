import { describe, expect, it } from 'vitest';

import type { Board, BoardCard } from '../api/board.schema';
import type { ApplicationStatus } from '../config/application-status';
import { countNextSteps } from './count-next-steps';

// Tuesday, 15:00 local time.
const NOW = new Date(2026, 10, 10, 15, 0);

function card(nextStepAt: Date | null): BoardCard {
  return {
    id: '2f3c1d2e-8a4b-4c5d-9e6f-7a8b9c0d1e2f',
    company: 'Acme Corp',
    role: 'Backend Developer',
    nextStepAt: nextStepAt?.toISOString() ?? null,
    nextStepLabel: null,
    contactCount: 0,
    logoKey: null,
  };
}

function boardOf(columns: [ApplicationStatus, BoardCard[]][]): Board {
  return { columns: columns.map(([status, cards]) => ({ status, cards })) };
}

describe('countNextSteps', () => {
  it('counts yesterday as overdue, and today, tomorrow and the day after as soon', () => {
    const board = boardOf([
      [
        'applied',
        [
          card(new Date(2026, 10, 9, 23, 59)),
          card(new Date(2026, 10, 10, 0, 0)),
          card(new Date(2026, 10, 11, 12, 0)),
          card(new Date(2026, 10, 12, 23, 59)),
          card(new Date(2026, 10, 13, 0, 0)),
        ],
      ],
    ]);

    expect(countNextSteps(board, NOW)).toStrictEqual({ overdue: 1, soon: 3 });
  });

  it('leaves out rejected applications, whatever their date', () => {
    const board = boardOf([
      ['applied', [card(new Date(2026, 10, 9, 12, 0))]],
      [
        'rejected',
        [
          card(new Date(2026, 10, 9, 12, 0)),
          card(new Date(2026, 10, 11, 12, 0)),
        ],
      ],
    ]);

    expect(countNextSteps(board, NOW)).toStrictEqual({ overdue: 1, soon: 0 });
  });

  it('counts an overdue offer', () => {
    const board = boardOf([['offer', [card(new Date(2026, 10, 8, 12, 0))]]]);

    expect(countNextSteps(board, NOW)).toStrictEqual({ overdue: 1, soon: 0 });
  });

  it('does not count applications without a next step', () => {
    const board = boardOf([['interview', [card(null)]]]);

    expect(countNextSteps(board, NOW)).toStrictEqual({ overdue: 0, soon: 0 });
  });
});
