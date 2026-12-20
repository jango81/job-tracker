import { describe, expect, it } from 'vitest';
import { ContractError, ProblemDetailsError } from '@/shared/api';
import { describeLoadFailure, isApplicationId } from './application-load';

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
