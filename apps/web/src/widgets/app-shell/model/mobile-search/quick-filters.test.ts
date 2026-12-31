import { describe, expect, it } from 'vitest';
import { type Board, type BoardCard } from '@/entities/application';
import { countQuickFilters, matchesQuickFilter } from './quick-filters';

const NOW = new Date(2026, 10, 9, 10, 0);

/** The local calendar day `days` from `NOW`, at noon. */
function day(days: number): string {
  return new Date(2026, 10, 9 + days, 12).toISOString();
}

function card(nextStepAt: string | null): BoardCard {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    company: 'Acme',
    role: 'Developer',
    nextStepAt,
    nextStepLabel: null,
    contactCount: 0,
    logoKey: null,
  };
}

describe('matchesQuickFilter', () => {
  it('passes an overdue application in any stage but rejected', () => {
    expect(matchesQuickFilter(card(day(-1)), 'applied', 'overdue', NOW)).toBe(
      true,
    );
    expect(matchesQuickFilter(card(day(-1)), 'rejected', 'overdue', NOW)).toBe(
      false,
    );
  });

  it('passes an application due today, tomorrow or the day after, but not a later one', () => {
    expect(matchesQuickFilter(card(day(0)), 'screening', 'soon', NOW)).toBe(
      true,
    );
    expect(matchesQuickFilter(card(day(2)), 'screening', 'soon', NOW)).toBe(
      true,
    );
    expect(matchesQuickFilter(card(day(3)), 'screening', 'soon', NOW)).toBe(
      false,
    );
  });

  it('leaves a rejected application out of due soon', () => {
    expect(matchesQuickFilter(card(day(1)), 'rejected', 'soon', NOW)).toBe(
      false,
    );
  });

  it('passes the applications of the interview stage only', () => {
    const cards = card(null);
    expect(matchesQuickFilter(cards, 'interview', 'interview', NOW)).toBe(true);
    expect(matchesQuickFilter(cards, 'offer', 'interview', NOW)).toBe(false);
  });
});

describe('countQuickFilters', () => {
  it('counts the overdue and due soon applications with the same rules as the filters', () => {
    const board: Board = {
      columns: [
        { status: 'applied', cards: [card(day(-1))] },
        {
          status: 'screening',
          cards: [card(day(0)), card(day(2)), card(day(5))],
        },
        { status: 'interview', cards: [card(null)] },
        { status: 'rejected', cards: [card(day(-2)), card(day(1))] },
      ],
    };

    expect(countQuickFilters(board, NOW)).toEqual({
      overdue: 1,
      soon: 2,
      interview: 1,
    });
  });

  it('counts the interview stage even when it has no next step', () => {
    const board: Board = {
      columns: [{ status: 'interview', cards: [card(null), card(null)] }],
    };

    expect(countQuickFilters(board, NOW).interview).toBe(2);
  });
});
