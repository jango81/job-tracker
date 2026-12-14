import { describe, expect, it } from 'vitest';
import { type Board, type BoardCard } from '@/entities/application';
import {
  describeSearchResult,
  findApplicationMatches,
  isSearchActive,
} from './find-matches';

const NOW = new Date(2026, 10, 9, 10, 0);

function card(id: number, company: string, role: string): BoardCard {
  return {
    id: `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`,
    company,
    role,
    nextStepAt: null,
    nextStepLabel: null,
    contactCount: 0,
  };
}

const board: Board = {
  columns: [
    { status: 'applied', cards: [card(1, 'Acme Corp', 'Backend Developer')] },
    {
      status: 'interview',
      cards: [
        card(2, 'Lumo Health', 'Software Engineer'),
        card(3, 'Acme Labs', 'Data Analyst'),
      ],
    },
    { status: 'rejected', cards: [card(4, 'Acme Retail', 'Web Developer')] },
  ],
};

describe('isSearchActive', () => {
  it('is inactive for blank text and no quick filter', () => {
    expect(isSearchActive({ query: '   ', quick: null })).toBe(false);
  });

  it('is active for text or for a quick filter', () => {
    expect(isSearchActive({ query: 'acme', quick: null })).toBe(true);
    expect(isSearchActive({ query: '', quick: 'interview' })).toBe(true);
  });
});

describe('findApplicationMatches', () => {
  it('returns the matches in board order, with their stage', () => {
    const matches = findApplicationMatches(
      board,
      { query: 'acme', quick: null },
      NOW,
    );

    expect(matches.map((match) => [match.status, match.card.company])).toEqual([
      ['applied', 'Acme Corp'],
      ['interview', 'Acme Labs'],
      ['rejected', 'Acme Retail'],
    ]);
  });

  it('narrows by the quick filter and the text together', () => {
    const matches = findApplicationMatches(
      board,
      { query: 'acme', quick: 'interview' },
      NOW,
    );

    expect(matches.map((match) => match.card.company)).toEqual(['Acme Labs']);
  });

  it('returns every application when the criteria are blank', () => {
    expect(
      findApplicationMatches(board, { query: '  ', quick: null }, NOW),
    ).toHaveLength(4);
  });
});

describe('describeSearchResult', () => {
  it('announces the number of applications found', () => {
    expect(describeSearchResult(0)).toBe('No applications match');
    expect(describeSearchResult(1)).toBe('1 application found');
    expect(describeSearchResult(3)).toBe('3 applications found');
  });
});
