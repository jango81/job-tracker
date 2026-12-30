import { describe, expect, it } from 'vitest';

import type { BoardCard } from '../api/board.schema';
import { matchesApplicationQuery } from './match-application-query';

function card(company: string, role: string): BoardCard {
  return {
    id: '2f3c1d2e-8a4b-4c5d-9e6f-7a8b9c0d1e2f',
    company,
    role,
    nextStepAt: null,
    nextStepLabel: null,
    contactCount: 0,
    logoKey: null,
  };
}

const lumo = card('Lumo Health', 'Software Engineer');

describe('matchesApplicationQuery', () => {
  it.each([
    ['a part of the company name', 'lumo'],
    ['a part of the role', 'engineer'],
    ['the company and the role read as one phrase', 'health software'],
  ])('matches %s', (_name, query) => {
    expect(matchesApplicationQuery(lumo, query)).toBe(true);
  });

  it('ignores case', () => {
    expect(matchesApplicationQuery(lumo, 'LUMO HEALTH')).toBe(true);
  });

  it('trims the text before matching', () => {
    expect(matchesApplicationQuery(lumo, '   lumo   ')).toBe(true);
  });

  it.each(['', '   ', '\t'])(
    'matches every application for blank text %j',
    (query) => {
      expect(matchesApplicationQuery(lumo, query)).toBe(true);
    },
  );

  it('does not match text that is in neither field', () => {
    expect(matchesApplicationQuery(lumo, 'nimbus')).toBe(false);
  });

  it('treats the final and the medial sigma of Greek as one letter', () => {
    // "ΟΔΟΣ" in capitals; the query is "οδος" with the final sigma, then "οδοσ" with the medial one.
    const greek = card('ΟΔΟΣ', 'Engineer');

    expect(matchesApplicationQuery(greek, 'οδος')).toBe(true);
    expect(matchesApplicationQuery(greek, 'οδοσ')).toBe(true);
  });

  it('does not match across the company and the role when a word is missing', () => {
    expect(matchesApplicationQuery(lumo, 'health engineer')).toBe(false);
  });
});
