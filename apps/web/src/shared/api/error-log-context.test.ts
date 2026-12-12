import {
  AxiosError,
  AxiosHeaders,
  type InternalAxiosRequestConfig,
} from 'axios';
import { describe, expect, it } from 'vitest';
import { ProblemDetailsError } from './problem-details';
import { toErrorLogContext } from './error-log-context';

/**
 * An axios request config as the library builds it, with a bearer token and a body that must
 * never reach a log. The cast only fills the fields of the config that the test does not read.
 */
function requestConfig(): InternalAxiosRequestConfig {
  return {
    url: '/applications/abc?search=Acme#notes',
    method: 'patch',
    headers: new AxiosHeaders({ Authorization: 'Bearer secret' }),
    data: '{"notes":"secret"}',
  } as InternalAxiosRequestConfig;
}

describe('toErrorLogContext', () => {
  it('keeps only the name, status, method and path of an AxiosError', () => {
    const error = new AxiosError(
      'Request failed with status code 500',
      'ERR_BAD_REQUEST',
      requestConfig(),
      undefined,
      // The response is shaped like the one axios builds; only the status is read.
      { status: 500 } as AxiosError['response'],
    );

    const context = toErrorLogContext(error);

    expect(context).toEqual({
      errorName: 'AxiosError',
      status: 500,
      method: 'PATCH',
      route: '/applications/abc',
    });
    expect(JSON.stringify(context)).not.toContain('secret');
  });

  it('leaves out the status of an AxiosError without a response', () => {
    const error = new AxiosError(
      'Network Error',
      'ERR_NETWORK',
      requestConfig(),
    );

    expect(toErrorLogContext(error)).toStrictEqual({
      errorName: 'AxiosError',
      method: 'PATCH',
      route: '/applications/abc',
    });
  });

  it('keeps the status and the path of a ProblemDetailsError', () => {
    const error = new ProblemDetailsError({
      type: 'https://job-tracker.example/errors/validation-error',
      title: 'Request validation failed',
      status: 400,
      detail: 'Company: Acme secret',
      instance: '/applications?page=2',
      requestId: 'request-1',
    });

    const context = toErrorLogContext(error);

    expect(context).toStrictEqual({
      errorName: 'ProblemDetailsError',
      status: 400,
      route: '/applications',
    });
    expect(JSON.stringify(context)).not.toContain('secret');
  });

  it('keeps only the name of a plain Error, never its message', () => {
    const error = new TypeError('Failed to fetch module at /secret/chunk.js');

    expect(toErrorLogContext(error)).toStrictEqual({ errorName: 'TypeError' });
  });

  it.each([
    ['a string', 'a secret string'],
    ['a number', 42],
    ['null', null],
  ])('returns an unknown name for %s', (_label, value) => {
    expect(toErrorLogContext(value)).toStrictEqual({ errorName: 'unknown' });
  });
});
