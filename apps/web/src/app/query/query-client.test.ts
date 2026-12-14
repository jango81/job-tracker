import { afterEach, describe, expect, it, vi } from 'vitest';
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

describe('logQueryError', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('logs one error after the last retry, not one per attempt', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const queryClient = createQueryClient();

    await expect(
      queryClient.fetchQuery({
        queryKey: ['board'],
        queryFn: () => Promise.reject(problem(500)),
        retry: 2,
        retryDelay: 0,
      }),
    ).rejects.toBeInstanceOf(ProblemDetailsError);

    expect(error).toHaveBeenCalledOnce();
    expect(error).toHaveBeenCalledWith(
      'query failed',
      expect.objectContaining({ query: 'board', status: 500 }),
    );
  });

  it('logs a failed refetch as a warning while the cached data stays on screen', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const queryClient = createQueryClient();
    queryClient.setQueryData(['board'], { columns: [] });

    await expect(
      queryClient.fetchQuery({
        queryKey: ['board'],
        queryFn: () => Promise.reject(problem(503)),
        retry: false,
        staleTime: 0,
      }),
    ).rejects.toBeInstanceOf(ProblemDetailsError);

    expect(warn).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledWith(
      'query refetch failed, cached data kept',
      expect.objectContaining({ query: 'board', status: 503 }),
    );
    expect(error).not.toHaveBeenCalled();
  });

  it.each([
    ['a contract break', () => new ContractError('GET /board', [])],
    ['an ended token session', () => new SessionEndedError()],
    ['a 404 answer', () => problem(404)],
  ])(
    'does not log %s, which is logged elsewhere or expected',
    async (_, makeError) => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const queryClient = createQueryClient();

      await expect(
        queryClient.fetchQuery({
          queryKey: ['board'],
          queryFn: () => Promise.reject(makeError()),
        }),
      ).rejects.toThrow();

      expect(error).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
    },
  );

  it('keeps the message, the response body and the rest of the query key out of the log', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const queryClient = createQueryClient();
    const secret = 'recruiter.jane@example.com';

    await expect(
      queryClient.fetchQuery({
        queryKey: ['board', { email: secret }],
        queryFn: () =>
          Promise.reject(new Error(`request for ${secret} failed`)),
        retry: false,
      }),
    ).rejects.toThrow();

    expect(error).toHaveBeenCalledOnce();
    expect(error).toHaveBeenCalledWith('query failed', expect.any(Object));
    expect(JSON.stringify(error.mock.calls)).not.toContain(secret);
    expect(error.mock.calls[0]?.[1]).toStrictEqual({
      query: 'board',
      errorName: 'Error',
    });
  });
});
