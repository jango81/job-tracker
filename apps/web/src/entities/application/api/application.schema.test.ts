import { describe, expect, it } from 'vitest';
import { applicationSchema } from './application.schema';

const application = {
  id: '2f3c1d2e-8a4b-4c5d-9e6f-7a8b9c0d1e2f',
  company: 'Lumo Health',
  role: 'Software Engineer',
  vacancyUrl: null,
  status: 'applied',
  position: 0,
  nextStepAt: null,
  nextStepLabel: null,
  notes: null,
  createdAt: '2026-11-07T10:15:30.000Z',
  updatedAt: '2026-11-07T10:15:30.000Z',
};

describe('applicationSchema logoKey', () => {
  it.each([
    ['a key', '0123456789abcdef'.repeat(4)],
    ['null', null],
  ])('keeps %s', (_case, logoKey) => {
    expect(applicationSchema.parse({ ...application, logoKey }).logoKey).toBe(
      logoKey,
    );
  });

  it('reads a missing key as null', () => {
    expect(applicationSchema.parse(application).logoKey).toBeNull();
  });
});
