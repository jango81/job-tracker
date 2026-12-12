import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContractError, ProblemDetailsError } from '@/shared/api';
import type { ProblemDetails } from '@/shared/api';
import {
  AccountLoadError,
  describeAuthFailure,
  logUnexpectedAuthFailure,
  logUnmappedAuthPointers,
} from './auth-errors';

const GENERIC = {
  kind: 'alert',
  title: 'Something went wrong. Check your connection and try again.',
};

const UNEXPECTED = {
  kind: 'alert',
  title: 'We could not complete the request. Try again in a moment.',
};

const MIXED_ALERT_TITLE =
  'Some details could not be accepted. Check the highlighted fields and try again.';

const UNAVAILABLE = {
  kind: 'alert',
  title: 'The service is temporarily unavailable. Try again in a moment.',
};

/** A problem error as `toProblemDetailsError` builds it from an API response. */
function problem(
  status: number,
  errorType: string,
  extra: Partial<ProblemDetails> = {},
): ProblemDetailsError {
  return new ProblemDetailsError({
    type: `https://job-tracker.example/errors/${errorType}`,
    title: 'Problem',
    status,
    instance: '/api/v1/auth/login',
    requestId: 'test-request-id',
    ...extra,
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('describeAuthFailure', () => {
  it.each([
    {
      name: 'a 401 on sign-in',
      error: problem(401, 'unauthenticated'),
      mode: 'sign-in' as const,
      expected: {
        kind: 'alert',
        title: 'Email or password is incorrect.',
        text: 'Check them and try again.',
      },
    },
    {
      name: 'a 401 on sign-up',
      error: problem(401, 'unauthenticated'),
      mode: 'sign-up' as const,
      expected: UNEXPECTED,
    },
    {
      name: 'a 409 on sign-up, as a field error on the email',
      error: problem(409, 'conflict'),
      mode: 'sign-up' as const,
      expected: {
        kind: 'fields',
        fields: [
          {
            name: 'email',
            message: 'This email is already registered. Sign in instead.',
          },
        ],
      },
    },
    {
      name: 'a 409 on sign-in',
      error: problem(409, 'conflict'),
      mode: 'sign-in' as const,
      expected: UNEXPECTED,
    },
    {
      name: 'a 429',
      error: problem(429, 'rate-limited'),
      mode: 'sign-in' as const,
      expected: {
        kind: 'alert',
        title: 'Too many attempts. Wait a minute and try again.',
      },
    },
    {
      name: 'a 500',
      error: problem(500, 'internal-error'),
      mode: 'sign-in' as const,
      expected: UNAVAILABLE,
    },
    {
      name: 'a 503',
      error: problem(503, 'service-unavailable'),
      mode: 'sign-up' as const,
      expected: UNAVAILABLE,
    },
    {
      name: 'a contract error',
      error: new ContractError('POST /auth/login', []),
      mode: 'sign-in' as const,
      expected: GENERIC,
    },
    {
      name: 'an error that is not from the API',
      error: new TypeError('Network Error'),
      mode: 'sign-in' as const,
      expected: GENERIC,
    },
  ])('maps $name', ({ error, mode, expected }) => {
    expect(describeAuthFailure(error, mode)).toEqual(expected);
  });

  it.each([
    ['email', '#/email', 'Enter a valid address.'],
    ['password', '#/password', 'Too common.'],
  ] as const)(
    'puts a 400 with the %s pointer on that field, with the server detail',
    (name, pointer, detail) => {
      const error = problem(400, 'validation-error', {
        errors: [{ pointer, detail }],
      });

      expect(describeAuthFailure(error, 'sign-up')).toEqual({
        kind: 'fields',
        fields: [{ name, message: detail }],
      });
    },
  );

  it('shows the unexpected message for a 400 whose pointer names no form field', () => {
    const error = problem(400, 'validation-error', {
      errors: [{ pointer: '#/company', detail: 'Unknown field.' }],
    });

    expect(describeAuthFailure(error, 'sign-in')).toEqual(UNEXPECTED);
  });

  it('keeps the field errors of a 400 and adds the mixed alert when some pointers name no field', () => {
    const error = problem(400, 'validation-error', {
      errors: [
        { pointer: '#/email', detail: 'This address is not accepted.' },
        { pointer: '#/company', detail: 'Unknown field.' },
      ],
    });

    expect(describeAuthFailure(error, 'sign-up')).toEqual({
      kind: 'fields',
      fields: [{ name: 'email', message: 'This address is not accepted.' }],
      alert: { title: MIXED_ALERT_TITLE },
    });
  });

  it('counts several unmatched pointers under one mixed alert next to a matched field', () => {
    const error = problem(400, 'validation-error', {
      errors: [
        { pointer: '#/password', detail: 'Too common.' },
        { pointer: '#/company', detail: 'Unknown field.' },
        { pointer: '#/role', detail: 'Unknown field.' },
      ],
    });

    expect(describeAuthFailure(error, 'sign-up')).toEqual({
      kind: 'fields',
      fields: [{ name: 'password', message: 'Too common.' }],
      alert: { title: MIXED_ALERT_TITLE },
    });
  });

  it.each([
    {
      name: 'a 401 with another errorType on sign-in',
      error: problem(401, 'rate-limited'),
      mode: 'sign-in' as const,
    },
    {
      name: 'a 409 with another errorType on sign-up',
      error: problem(409, 'unauthenticated'),
      mode: 'sign-up' as const,
    },
    {
      name: 'a 429 with another errorType',
      error: problem(429, 'conflict'),
      mode: 'sign-in' as const,
    },
    {
      name: 'a 400 with another errorType',
      error: problem(400, 'application-not-found', {
        errors: [{ pointer: '#/email', detail: 'Ignored.' }],
      }),
      mode: 'sign-in' as const,
    },
    {
      name: 'a 404 that the form has no message for',
      error: problem(404, 'application-not-found'),
      mode: 'sign-in' as const,
    },
  ])('shows the unexpected message for $name', ({ error, mode }) => {
    expect(describeAuthFailure(error, mode)).toEqual(UNEXPECTED);
  });

  it('shows the unavailable alert for a 5xx whatever its errorType', () => {
    expect(
      describeAuthFailure(problem(502, 'some-new-type'), 'sign-in'),
    ).toEqual(UNAVAILABLE);
  });

  describe('when the account load fails after a good sign-in', () => {
    it('does not show the wrong-password message for a 401 from the account load', () => {
      const error = new AccountLoadError(problem(401, 'unauthenticated'));

      const failure = describeAuthFailure(error, 'sign-in');

      expect(failure).toEqual(UNEXPECTED);
      expect(JSON.stringify(failure)).not.toContain('Email or password');
    });

    it('shows the unexpected message for another problem from the account load', () => {
      const error = new AccountLoadError(problem(404, 'application-not-found'));

      expect(describeAuthFailure(error, 'sign-up')).toEqual(UNEXPECTED);
    });

    it('shows the unavailable alert for a 503 from the account load', () => {
      const error = new AccountLoadError(problem(503, 'service-unavailable'));

      expect(describeAuthFailure(error, 'sign-in')).toEqual(UNAVAILABLE);
    });

    it('shows the rate-limit alert for a 429 from the account load', () => {
      const error = new AccountLoadError(problem(429, 'rate-limited'));

      expect(describeAuthFailure(error, 'sign-in')).toEqual({
        kind: 'alert',
        title: 'Too many attempts. Wait a minute and try again.',
      });
    });

    it('shows the connection message for a network error during the account load', () => {
      const error = new AccountLoadError(new TypeError('Network Error'));

      expect(describeAuthFailure(error, 'sign-in')).toEqual(GENERIC);
    });
  });
});

describe('logUnexpectedAuthFailure', () => {
  it('logs a network failure once, with the mode and the error name only', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    logUnexpectedAuthFailure(new TypeError('Network Error'), 'sign-in');

    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith('authentication request failed', {
      mode: 'sign-in',
      errorName: 'TypeError',
    });
  });

  it('does not log a problem answer, which is expected', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    logUnexpectedAuthFailure(problem(401, 'unauthenticated'), 'sign-in');

    expect(consoleError).not.toHaveBeenCalled();
  });

  it('does not log a contract error, which the parser already logged', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    logUnexpectedAuthFailure(
      new ContractError('POST /auth/login', []),
      'sign-in',
    );

    expect(consoleError).not.toHaveBeenCalled();
  });

  it('logs a network failure of the account load with the error name of the original error', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    logUnexpectedAuthFailure(
      new AccountLoadError(new TypeError('Network Error')),
      'sign-in',
    );

    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith('authentication request failed', {
      mode: 'sign-in',
      errorName: 'TypeError',
    });
  });

  it('does not log a problem answer of the account load, which is expected', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    logUnexpectedAuthFailure(
      new AccountLoadError(problem(503, 'service-unavailable')),
      'sign-in',
    );

    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe('logUnmappedAuthPointers', () => {
  it('logs a warning with the count of unmatched pointers only, once', () => {
    const consoleWarn = vi
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const error = problem(400, 'validation-error', {
      errors: [
        { pointer: '#/email', detail: 'This address is not accepted.' },
        { pointer: '#/company', detail: 'Secret looking detail.' },
        { pointer: '#/role', detail: 'Another detail.' },
      ],
    });

    logUnmappedAuthPointers(error, 'sign-up');

    expect(consoleWarn).toHaveBeenCalledTimes(1);
    expect(consoleWarn).toHaveBeenCalledWith(
      'auth validation pointer not mapped',
      {
        mode: 'sign-up',
        unmatchedCount: 2,
      },
    );
    expect(consoleError).not.toHaveBeenCalled();
    expect(JSON.stringify(consoleWarn.mock.calls)).not.toContain('#/company');
    expect(JSON.stringify(consoleWarn.mock.calls)).not.toContain(
      'Secret looking detail.',
    );
  });

  it('logs the count when every pointer of the 400 is unmatched', () => {
    const consoleWarn = vi
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);
    const error = problem(400, 'validation-error', {
      errors: [{ pointer: '#/company', detail: 'Unknown field.' }],
    });

    logUnmappedAuthPointers(error, 'sign-in');

    expect(consoleWarn).toHaveBeenCalledTimes(1);
    expect(consoleWarn).toHaveBeenCalledWith(
      'auth validation pointer not mapped',
      {
        mode: 'sign-in',
        unmatchedCount: 1,
      },
    );
  });

  it('does not log when every pointer names a form field', () => {
    const consoleWarn = vi
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);
    const error = problem(400, 'validation-error', {
      errors: [{ pointer: '#/email', detail: 'This address is not accepted.' }],
    });

    logUnmappedAuthPointers(error, 'sign-in');

    expect(consoleWarn).not.toHaveBeenCalled();
  });

  it('does not log for a 400 that is not a validation error, or for other statuses', () => {
    const consoleWarn = vi
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);

    logUnmappedAuthPointers(
      problem(400, 'application-not-found', {
        errors: [{ pointer: '#/company', detail: 'Unknown field.' }],
      }),
      'sign-in',
    );
    logUnmappedAuthPointers(
      problem(401, 'unauthenticated', {
        errors: [{ pointer: '#/company', detail: 'Unknown field.' }],
      }),
      'sign-in',
    );
    logUnmappedAuthPointers(new TypeError('Network Error'), 'sign-in');

    expect(consoleWarn).not.toHaveBeenCalled();
  });
});
