import {
  AxiosError,
  AxiosHeaders,
  type InternalAxiosRequestConfig,
} from 'axios';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from 'vitest';
import { reactRootErrorHandlers, reportReactError } from './report-react-error';

let consoleError: MockInstance<typeof console.error>;

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** A request config with a bearer token and a body; the cast fills only what the test does not read. */
function requestConfig(): InternalAxiosRequestConfig {
  return {
    url: '/applications/abc?search=Acme',
    method: 'get',
    headers: new AxiosHeaders({ Authorization: 'Bearer secret' }),
    data: '{"notes":"secret"}',
  } as InternalAxiosRequestConfig;
}

describe('reportReactError', () => {
  it('logs an AxiosError with its safe context only, never the bearer token', () => {
    const error = new AxiosError(
      'Request failed with status code 500',
      'ERR_BAD_REQUEST',
      requestConfig(),
      undefined,
      // The response is shaped like the one axios builds; only the status is read.
      { status: 500 } as AxiosError['response'],
    );

    reportReactError('uncaught', error);

    expect(consoleError.mock.calls).toStrictEqual([
      [
        'react error',
        {
          kind: 'uncaught',
          errorName: 'AxiosError',
          status: 500,
          method: 'GET',
          route: '/applications/abc',
        },
      ],
    ]);
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain('secret');
  });

  it('logs a recoverable error without its message', () => {
    reportReactError('recoverable', new Error('secret detail'));

    expect(consoleError.mock.calls).toStrictEqual([
      ['react error', { kind: 'recoverable', errorName: 'Error' }],
    ]);
  });
});

describe('reactRootErrorHandlers', () => {
  it('logs an uncaught error with its safe context', () => {
    reactRootErrorHandlers.onUncaughtError(new TypeError('boom'));

    expect(consoleError).toHaveBeenCalledWith('react error', {
      kind: 'uncaught',
      errorName: 'TypeError',
    });
  });

  it('logs nothing for a caught error, because RouteErrorPage logs it', () => {
    reactRootErrorHandlers.onCaughtError(new Error('page failed'));

    expect(consoleError).not.toHaveBeenCalled();
  });
});
