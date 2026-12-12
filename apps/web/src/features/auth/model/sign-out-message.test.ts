import { AxiosError } from 'axios';
import { describe, expect, it } from 'vitest';
import { ProblemDetailsError } from '@/shared/api';
import { signOutFailureMessage } from './sign-out-message';

function problem(status: number, type: string): ProblemDetailsError {
  return new ProblemDetailsError({
    type: `https://job-tracker.example/errors/${type}`,
    title: 'Problem',
    status,
    instance: '/api/v1/auth/logout',
    requestId: 'request-1',
  });
}

describe('signOutFailureMessage', () => {
  it('asks to check the connection when no answer came', () => {
    const error = new AxiosError('Network Error', 'ERR_NETWORK');

    expect(signOutFailureMessage(error)).toBe(
      'Could not sign out. Check your connection and try again.',
    );
  });

  it('asks to wait when the server rate limits the sign-out', () => {
    expect(signOutFailureMessage(problem(429, 'rate-limited'))).toBe(
      'Too many attempts. Wait a minute and try again.',
    );
  });

  it.each([
    ['a server error', problem(500, 'internal-error')],
    ['an unexpected value', 'boom'],
  ])('gives the plain message for %s', (_label, error) => {
    expect(signOutFailureMessage(error)).toBe('Could not sign out. Try again.');
  });
});
