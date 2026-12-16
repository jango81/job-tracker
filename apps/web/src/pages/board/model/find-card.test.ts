import { describe, expect, it } from 'vitest';
import { buildBoardCard } from '../../../../test/msw/handlers/board';
import { findCard } from './find-card';

const acme = buildBoardCard({ company: 'Acme Corp' });
const orbit = buildBoardCard({ company: 'Orbit Tech' });

const stages = [
  { status: 'applied' as const, cards: [acme] },
  { status: 'interview' as const, cards: [orbit] },
];

describe('findCard', () => {
  it('returns the card and the stage it is in', () => {
    expect(findCard(stages, orbit.id)).toEqual({
      card: orbit,
      status: 'interview',
    });
  });

  it('returns null for a card that no stage has', () => {
    expect(findCard(stages, 'unknown-card')).toBeNull();
  });

  it('returns null when there are no stages', () => {
    expect(findCard([], acme.id)).toBeNull();
  });
});
