import { describe, expect, it } from 'vitest';
import { ContractError, ProblemDetailsError } from '@/shared/api';
import {
  describeLoadFailure,
  getApplicationLoadState,
  isApplicationId,
} from './application-load';

function problem(errorType: string, status: number): ProblemDetailsError {
  return new ProblemDetailsError({
    type: `https://job-tracker.example/errors/${errorType}`,
    title: errorType,
    status,
    instance: '/api/v1/applications/x',
    requestId: 'test-request-id',
  });
}

describe('isApplicationId', () => {
  it('accepts a UUID', () => {
    expect(isApplicationId('5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b')).toBe(true);
  });

  it.each([
    { where: 'a short word', id: 'abc' },
    { where: 'an empty id', id: '' },
    { where: 'a UUID with a missing group', id: '5c7e9f2a-1b3d-4e6f-8a9b' },
    {
      where: 'a UUID with extra text',
      id: '5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b/x',
    },
  ])('rejects $where', ({ id }) => {
    expect(isApplicationId(id)).toBe(false);
  });
});

describe('describeLoadFailure', () => {
  it('reads application-not-found as not found', () => {
    expect(describeLoadFailure(problem('application-not-found', 404))).toBe(
      'not-found',
    );
  });

  it.each([
    { where: 'a server error', error: problem('service-unavailable', 503) },
    {
      where: 'an unauthenticated answer',
      error: problem('unauthenticated', 401),
    },
    {
      where: 'a response that breaks the contract',
      error: new ContractError('GET /applications/:id', []),
    },
    { where: 'a network failure', error: new Error('Network Error') },
  ])('reads $where as an error', ({ error }) => {
    expect(describeLoadFailure(error)).toBe('error');
  });
});

const NOTHING_YET = {
  hasData: false,
  isError: false,
  error: null,
  fetchStatus: 'fetching',
} as const;

describe('getApplicationLoadState', () => {
  it('shows the loading placeholder while the first load runs', () => {
    expect(getApplicationLoadState(NOTHING_YET, null)).toEqual({
      loaded: false,
      skeleton: true,
      failure: null,
      retrying: false,
    });
  });

  it('shows the form whenever the application is there, even after a failed refetch', () => {
    expect(
      getApplicationLoadState(
        {
          hasData: true,
          isError: true,
          error: new Error('x'),
          fetchStatus: 'idle',
        },
        'error',
      ),
    ).toEqual({
      loaded: true,
      skeleton: false,
      failure: null,
      retrying: false,
    });
  });

  it('shows an error, not an endless skeleton, while the first load is paused offline', () => {
    expect(
      getApplicationLoadState({ ...NOTHING_YET, fetchStatus: 'paused' }, null),
    ).toEqual({
      loaded: false,
      skeleton: false,
      failure: 'error',
      retrying: false,
    });
  });

  it('shows not found for a 404 and an error for any other failure', () => {
    const notFound = {
      hasData: false,
      isError: true,
      error: problem('application-not-found', 404),
      fetchStatus: 'idle',
    } as const;
    const serverError = {
      ...notFound,
      error: problem('service-unavailable', 503),
    };

    expect(getApplicationLoadState(notFound, null).failure).toBe('not-found');
    expect(getApplicationLoadState(serverError, null).failure).toBe('error');
  });

  it('keeps the error and marks Try again busy while the retry runs', () => {
    expect(
      getApplicationLoadState(
        { ...NOTHING_YET, fetchStatus: 'fetching' },
        'error',
      ),
    ).toEqual({
      loaded: false,
      skeleton: false,
      failure: 'error',
      retrying: true,
    });
  });

  it('keeps not found while a retry runs after a 404', () => {
    expect(getApplicationLoadState(NOTHING_YET, 'not-found')).toEqual({
      loaded: false,
      skeleton: false,
      failure: 'not-found',
      retrying: true,
    });
  });

  it('shows the failure the retry gives when it differs from the one shown before', () => {
    const notFound = {
      hasData: false,
      isError: true,
      error: problem('application-not-found', 404),
      fetchStatus: 'idle',
    } as const;

    expect(getApplicationLoadState(notFound, 'error').failure).toBe(
      'not-found',
    );
  });
});
