import { describe, expect, it } from 'vitest';
import { ProblemDetailsError } from '@/shared/api';
import { classifyFailure } from './autofill-failure';

const NOW = new Date('2026-12-29T12:00:00Z');

function rateLimited(retryAfterSeconds: number) {
  return new ProblemDetailsError({
    type: 'https://job-tracker.example/errors/rate-limited',
    title: 'Too many requests',
    status: 429,
    instance: '/api/v1/applications/extract',
    requestId: 'r',
    retryAfterSeconds,
  });
}

function availability(remaining: number, resetsAt = '2026-12-30T00:00:00Z') {
  return {
    status: 'available' as const,
    quota: { limit: 30, remaining, resetsAt },
  };
}

describe('classifyFailure of rate-limited', () => {
  it.each([
    [
      'the daily limit when the wait runs until the reset',
      43_200,
      0,
      'dailyLimit',
    ],
    ['a running last attempt when the wait is short', 5, 0, 'tooMany'],
    ['a short limit while attempts are left', 43_200, 3, 'tooMany'],
  ])('is %s', (_name, wait, remaining, kind) => {
    expect(
      classifyFailure(rateLimited(wait), availability(remaining), NOW),
    ).toEqual({ kind });
  });

  it('is the daily limit when the reset is seconds away', () => {
    expect(
      classifyFailure(
        rateLimited(30),
        availability(0, '2026-12-29T12:00:30Z'),
        NOW,
      ),
    ).toEqual({ kind: 'dailyLimit' });
  });

  it('is the daily limit for a long wait when the availability is unknown', () => {
    expect(classifyFailure(rateLimited(3600), undefined, NOW)).toEqual({
      kind: 'dailyLimit',
    });
  });

  it('is a short limit for a short wait when the availability is unknown', () => {
    expect(classifyFailure(rateLimited(5), undefined, NOW)).toEqual({
      kind: 'tooMany',
    });
  });
});
