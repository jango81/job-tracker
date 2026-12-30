import { describe, expect, it } from 'vitest';
import { boardCardSchema } from './board.schema';

const card = {
  id: '2f3c1d2e-8a4b-4c5d-9e6f-7a8b9c0d1e2f',
  company: 'Lumo Health',
  role: 'Software Engineer',
  nextStepAt: null,
  nextStepLabel: null,
  contactCount: 0,
};

describe('boardCardSchema logoKey', () => {
  it.each([
    ['a key', '0123456789abcdef'.repeat(4)],
    ['null', null],
  ])('keeps %s', (_case, logoKey) => {
    expect(boardCardSchema.parse({ ...card, logoKey }).logoKey).toBe(logoKey);
  });

  it('reads a missing key as null', () => {
    expect(boardCardSchema.parse(card).logoKey).toBeNull();
  });
});
