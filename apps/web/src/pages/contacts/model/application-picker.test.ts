import { describe, expect, it } from 'vitest';
import type { Board } from '@/entities/application';
import {
  filterApplications,
  isContactLimitReached,
  listApplications,
  type PickerApplication,
} from './application-picker';

const board: Board = {
  columns: [
    {
      status: 'applied',
      cards: [
        {
          id: '60000000-0000-4000-8000-000000000001',
          company: 'Acme Corp',
          role: 'Backend Developer',
          nextStepAt: null,
          nextStepLabel: null,
          contactCount: 0,
          logoUrl: null,
        },
      ],
    },
    {
      status: 'interview',
      cards: [
        {
          id: '60000000-0000-4000-8000-000000000002',
          company: 'Arctic Byte',
          role: 'Data Analyst',
          nextStepAt: null,
          nextStepLabel: null,
          contactCount: 20,
          logoUrl: null,
        },
      ],
    },
  ],
};

const applications: PickerApplication[] = listApplications(board);

describe('listApplications', () => {
  it('lists the cards in stage order, each with its stage', () => {
    expect(
      applications.map((application) => [
        application.company,
        application.status,
      ]),
    ).toEqual([
      ['Acme Corp', 'applied'],
      ['Arctic Byte', 'interview'],
    ]);
  });

  it('is empty for a board with no cards', () => {
    expect(
      listApplications({
        columns: [{ status: 'wishlist', cards: [] }],
      }),
    ).toEqual([]);
  });
});

describe('filterApplications', () => {
  it('keeps every application for blank text', () => {
    expect(filterApplications(applications, '   ')).toHaveLength(2);
  });

  it('matches the company or the role, ignoring case', () => {
    expect(
      filterApplications(applications, 'ARCTIC').map((app) => app.company),
    ).toEqual(['Arctic Byte']);
    expect(
      filterApplications(applications, 'backend').map((app) => app.company),
    ).toEqual(['Acme Corp']);
  });

  it('matches across the company and the role, as the board does', () => {
    expect(
      filterApplications(applications, 'corp backend').map(
        (app) => app.company,
      ),
    ).toEqual(['Acme Corp']);
  });

  it('returns nothing when no application matches', () => {
    expect(filterApplications(applications, 'zzz')).toEqual([]);
  });
});

describe('isContactLimitReached', () => {
  it('is false below the limit of 20 contacts', () => {
    expect(isContactLimitReached({ contactCount: 0 })).toBe(false);
    expect(isContactLimitReached({ contactCount: 19 })).toBe(false);
  });

  it('is true at the limit of 20 contacts', () => {
    expect(isContactLimitReached({ contactCount: 20 })).toBe(true);
  });
});
