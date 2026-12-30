import { describe, expect, it } from 'vitest';

import type {
  ApplicationStatus,
  Board,
  BoardCard,
} from '@/entities/application';
import {
  countFilterChips,
  describeFilterResult,
  filterBoard,
  isBoardEmpty,
  describeStageMatches,
  parseBoardFilter,
  stagesWithMatches,
} from './filter-board';

// Tuesday, 15:00 local time.
const NOW = new Date(2026, 10, 10, 15, 0);

function card(company: string, nextStepAt: Date | null): BoardCard {
  return {
    id: '2f3c1d2e-8a4b-4c5d-9e6f-7a8b9c0d1e2f',
    company,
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

// All six columns, as the API sends them. Overdue, due soon, later, no date, and rejected with an
// overdue date.
const board = boardOf([
  ['wishlist', []],
  ['applied', [card('Acme', new Date(2026, 10, 9, 12, 0))]],
  [
    'screening',
    [card('Lumo', new Date(2026, 10, 12, 12, 0)), card('Nimbus', null)],
  ],
  ['interview', [card('Arctic', new Date(2026, 10, 20, 12, 0))]],
  ['offer', []],
  ['rejected', [card('Halo', new Date(2026, 10, 9, 12, 0))]],
]);

function companiesOf(columns: ReturnType<typeof filterBoard>) {
  return columns.map((column) => ({
    status: column.status,
    companies: column.cards.map((c) => c.company),
  }));
}

describe('parseBoardFilter', () => {
  it.each([
    ['overdue', 'overdue'],
    ['soon', 'soon'],
    [null, 'all'],
    ['', 'all'],
    ['bogus', 'all'],
    ['OVERDUE', 'all'],
  ] as const)('reads %j as %s', (value, expected) => {
    expect(parseBoardFilter(value)).toBe(expected);
  });
});

describe('filterBoard', () => {
  it('keeps every card, rejected ones included, for the All filter', () => {
    expect(companiesOf(filterBoard(board, 'all', NOW))).toStrictEqual([
      { status: 'wishlist', companies: [] },
      { status: 'applied', companies: ['Acme'] },
      { status: 'screening', companies: ['Lumo', 'Nimbus'] },
      { status: 'interview', companies: ['Arctic'] },
      { status: 'offer', companies: [] },
      { status: 'rejected', companies: ['Halo'] },
    ]);
  });

  it('keeps only the overdue cards, and never a rejected one', () => {
    expect(companiesOf(filterBoard(board, 'overdue', NOW))).toStrictEqual([
      { status: 'wishlist', companies: [] },
      { status: 'applied', companies: ['Acme'] },
      { status: 'screening', companies: [] },
      { status: 'interview', companies: [] },
      { status: 'offer', companies: [] },
      { status: 'rejected', companies: [] },
    ]);
  });

  it('keeps only the cards due within two days', () => {
    const soon = filterBoard(board, 'soon', NOW);

    expect(
      soon.flatMap((column) => column.cards.map((c) => c.company)),
    ).toEqual(['Lumo']);
  });

  it('keeps the unfiltered count of each column', () => {
    const overdue = filterBoard(board, 'overdue', NOW);

    expect(overdue.map((column) => column.count)).toEqual([0, 1, 2, 1, 0, 1]);
  });
});

describe('filterBoard with search text', () => {
  it('keeps only the cards whose company or role matches, and the column counts', () => {
    const columns = filterBoard(board, 'all', NOW, 'LUMO');

    expect(companiesOf(columns).flatMap((c) => c.companies)).toEqual(['Lumo']);
    expect(columns.map((column) => column.count)).toEqual([0, 1, 2, 1, 0, 1]);
  });

  it('applies the chip and the search text together', () => {
    expect(
      filterBoard(board, 'overdue', NOW, 'acme').flatMap((c) =>
        c.cards.map((found) => found.company),
      ),
    ).toEqual(['Acme']);
    expect(
      filterBoard(board, 'overdue', NOW, 'lumo').flatMap((c) => c.cards),
    ).toEqual([]);
  });

  it('matches every card for blank search text', () => {
    expect(
      filterBoard(board, 'all', NOW, '   ').flatMap((c) => c.cards),
    ).toHaveLength(5);
  });
});

describe('countFilterChips', () => {
  it('counts every application for All, and the overdue and due-soon cards for the others', () => {
    expect(countFilterChips(board, NOW)).toStrictEqual({
      all: 5,
      overdue: 1,
      soon: 1,
    });
  });
});

describe('describeFilterResult', () => {
  it('says nothing while no filter is set', () => {
    expect(describeFilterResult('all', 5)).toBe('');
  });

  it.each([
    [0, 'No applications match'],
    [1, '1 application shown'],
    [3, '3 applications shown'],
  ])('describes %i shown applications', (shown, text) => {
    expect(describeFilterResult('overdue', shown)).toBe(text);
  });

  it('describes the search text as well as the chip', () => {
    expect(describeFilterResult('all', 0, 'zzz')).toBe('No applications match');
    expect(describeFilterResult('all', 1, 'lumo')).toBe('1 application shown');
  });

  it('says nothing for blank search text without a chip', () => {
    expect(describeFilterResult('all', 5, '   ')).toBe('');
  });

  it.each([
    [0, 'No applications match'],
    [1, '1 application matches'],
    [3, '3 applications match'],
  ])('counts %i matches on mobile, where one stage is shown', (shown, text) => {
    expect(describeFilterResult('overdue', shown, '', 'mobile')).toBe(text);
  });
});

describe('isBoardEmpty', () => {
  it('is true when no stage holds an application', () => {
    expect(
      isBoardEmpty(
        boardOf([
          ['applied', []],
          ['rejected', []],
        ]),
      ),
    ).toBe(true);
  });

  it('is false when any stage holds an application', () => {
    expect(
      isBoardEmpty(
        boardOf([
          ['applied', []],
          ['screening', [card('Acme', null)]],
        ]),
      ),
    ).toBe(false);
  });

  it('is false for a board with only rejected applications', () => {
    expect(isBoardEmpty(boardOf([['rejected', [card('Acme', null)]]]))).toBe(
      false,
    );
  });
});

describe('stagesWithMatches', () => {
  it('lists the other stages with cards, in status order, and leaves out the open one', () => {
    const columns = [
      { status: 'applied' as const, count: 1, cards: [card('Acme', null)] },
      { status: 'screening' as const, count: 1, cards: [card('Lumo', null)] },
      { status: 'interview' as const, count: 2, cards: [] },
      { status: 'offer' as const, count: 1, cards: [card('Nimbus', null)] },
    ];

    expect(stagesWithMatches(columns, 'interview')).toEqual([
      'applied',
      'screening',
      'offer',
    ]);
    expect(stagesWithMatches(columns, 'applied')).toEqual([
      'screening',
      'offer',
    ]);
  });
});

describe('describeStageMatches', () => {
  it('says nothing when no other stage has a match', () => {
    expect(describeStageMatches([])).toBeNull();
  });

  it('names one stage', () => {
    expect(describeStageMatches(['screening'])).toBe('Matches in Screening.');
  });

  it('names two stages with "and"', () => {
    expect(describeStageMatches(['screening', 'interview'])).toBe(
      'Matches in Screening and Interview.',
    );
  });

  it('names three or more stages with commas and a final "and"', () => {
    expect(describeStageMatches(['applied', 'screening', 'interview'])).toBe(
      'Matches in Applied, Screening and Interview.',
    );
    expect(
      describeStageMatches(['applied', 'screening', 'interview', 'offer']),
    ).toBe('Matches in Applied, Screening, Interview and Offer.');
  });
});
