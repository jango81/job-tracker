import { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ContractError,
  ProblemDetailsError,
  SessionEndedError,
  type ProblemDetails,
} from '@/shared/api';
import { describeRequestFailure, logRequestFailure } from './request-failure';

const FALLBACK = 'We could not delete the application. Try again.';
const NETWORK =
  'Could not reach the server. Check your connection and try again.';
const RATE_LIMITED = 'Too many requests. Wait a minute and try again.';

function problem(status: number, errorType: string): ProblemDetailsError {
  const body: ProblemDetails = {
    type: `https://job-tracker.example/errors/${errorType}`,
    title: 'Problem',
    status,
    instance: '/api/v1/applications/one',
    requestId: 'test-request-id',
  };
  return new ProblemDetailsError(body);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('describeRequestFailure', () => {
  it('names the network failure when the request got no answer', () => {
    const error = new AxiosError('Network Error', 'ERR_NETWORK');

    expect(describeRequestFailure(error, FALLBACK)).toBe(NETWORK);
  });

  it('asks for a wait on a rate limit', () => {
    expect(describeRequestFailure(problem(429, 'rate-limited'), FALLBACK)).toBe(
      RATE_LIMITED,
    );
  });

  it.each([
    ['a 5xx answer', problem(503, 'service-unavailable')],
    ['a 404 of another type', problem(404, 'resource-not-found')],
    ['a value that is not an error', 'boom'],
  ])('shows the fallback for %s', (_label, error) => {
    expect(describeRequestFailure(error, FALLBACK)).toBe(FALLBACK);
  });

  it('does not treat a 429 of another type as a rate limit', () => {
    expect(describeRequestFailure(problem(429, 'other'), FALLBACK)).toBe(
      FALLBACK,
    );
  });
});

describe('logRequestFailure', () => {
  it('logs a network failure once, with the name and the method only', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const error = new AxiosError('Network Error', 'ERR_NETWORK');
    error.config = {
      method: 'delete',
      url: '/api/v1/applications/one',
      headers: new AxiosHeaders(),
    };

    logRequestFailure('application delete failed', error);

    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith('application delete failed', {
      errorName: 'AxiosError',
      method: 'DELETE',
      route: '/api/v1/applications/one',
    });
  });

  it('logs a 5xx answer with its status and the path only', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    logRequestFailure(
      'application delete failed',
      problem(503, 'service-unavailable'),
    );

    expect(consoleError).toHaveBeenCalledWith('application delete failed', {
      errorName: 'ProblemDetailsError',
      status: 503,
      route: '/api/v1/applications/one',
    });
  });

  it.each([
    ['a 429', problem(429, 'rate-limited')],
    ['a 404', problem(404, 'application-not-found')],
    ['a contract error', new ContractError('DELETE /x', [])],
    ['a session that ended', new SessionEndedError()],
  ])('does not log %s', (_label, error) => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    logRequestFailure('application delete failed', error);

    expect(consoleError).not.toHaveBeenCalled();
  });

  it('never logs the message of a plain error, which can hold user text', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    logRequestFailure('application delete failed', new TypeError('Acme Corp'));

    expect(consoleError).toHaveBeenCalledWith('application delete failed', {
      errorName: 'TypeError',
    });
  });
});
