import { describe, expect, it } from 'vitest';
import {
  ContractError,
  ProblemDetailsError,
  SessionEndedError,
} from '@/shared/api';
import { createQueryClient, shouldRetryQuery } from './query-client';

function problem(status: number): ProblemDetailsError {
  return new ProblemDetailsError({
    type: 'https://job-tracker.example/errors/validation-error',
    title: 'Problem',
    status,
    instance: '/api/v1/board',
    requestId: 'req-1',
  });
}

describe('shouldRetryQuery', () => {
  it.each([400, 401, 404, 429])(
    'does not retry a %i answer, whatever the failure count',
    (status) => {
      expect(shouldRetryQuery(0, problem(status))).toBe(false);
    },
  );

  it('does not retry a contract break', () => {
    const error = new ContractError('GET /board', []);

    expect(shouldRetryQuery(0, error)).toBe(false);
  });

  it.each([500, 503])(
    'retries a %i answer while fewer than three retries failed',
    (status) => {
      expect(shouldRetryQuery(0, problem(status))).toBe(true);
      expect(shouldRetryQuery(2, problem(status))).toBe(true);
    },
  );

  it('stops retrying a 5xx answer after three failed retries', () => {
    expect(shouldRetryQuery(3, problem(503))).toBe(false);
  });

  it('retries a network error while fewer than three retries failed', () => {
    const networkError = new Error('Network Error');

    expect(shouldRetryQuery(1, networkError)).toBe(true);
    expect(shouldRetryQuery(3, networkError)).toBe(false);
  });
});

describe('createQueryClient', () => {
  it('uses the retry policy for queries by default', () => {
    const queryClient = createQueryClient();

    expect(queryClient.getDefaultOptions().queries?.retry).toBe(
      shouldRetryQuery,
    );
  });
});

describe('shouldRetryQuery for an ended token session', () => {
  it('does not retry an answer of a token session that has ended', () => {
    expect(shouldRetryQuery(0, new SessionEndedError())).toBe(false);
  });
});
