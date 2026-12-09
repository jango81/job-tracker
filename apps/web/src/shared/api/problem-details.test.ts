import axios, { type AxiosError } from 'axios';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '../../../test/msw/server';
import { logger } from '@/shared/lib';
import { api } from './client';
import { ContractError } from './contract-error';
import {
  ProblemDetailsError,
  problemDetailsSchema,
  toProblemDetailsError,
  type ProblemDetails,
} from './problem-details';

const PROBLEM_URL = '/api/v1/problem';
const PROBLEM_PATH = '/problem';
const PROBLEM_CONTENT_TYPE = 'application/problem+json; charset=utf-8';

function buildProblem(overrides: Partial<ProblemDetails> = {}): ProblemDetails {
  return {
    type: 'https://job-tracker.example/errors/validation-error',
    title: 'Validation failed',
    status: 400,
    instance: PROBLEM_URL,
    requestId: 'req-1',
    ...overrides,
  };
}

/** Registers a handler for PROBLEM_URL that answers with the raw body and the given content type. */
function respondWith(status: number, body: string, contentType: string): void {
  server.use(
    http.get(PROBLEM_URL, () => {
      return new HttpResponse(body, {
        status,
        headers: { 'Content-Type': contentType },
      });
    }),
  );
}

/** Resolves with the reason of a rejected request, and fails the test if the request resolves. */
async function captureRejection(request: Promise<unknown>): Promise<unknown> {
  try {
    await request;
  } catch (reason: unknown) {
    return reason;
  }
  throw new Error('expected the request to reject');
}

/** Returns the value a synchronous function throws, and fails the test if it returns. */
function captureThrow(action: () => void): unknown {
  try {
    action();
  } catch (reason: unknown) {
    return reason;
  }
  throw new Error('expected the call to throw');
}

function assertProblemDetailsError(
  error: unknown,
): asserts error is ProblemDetailsError {
  expect(error).toBeInstanceOf(ProblemDetailsError);
}

function assertAxiosError(error: unknown): asserts error is AxiosError {
  expect(axios.isAxiosError(error)).toBe(true);
}

function assertContractError(error: unknown): asserts error is ContractError {
  expect(error).toBeInstanceOf(ContractError);
}

describe('api client problem details', () => {
  it('rejects a problem response with a ProblemDetailsError that exposes its fields', async () => {
    respondWith(
      400,
      JSON.stringify(
        buildProblem({
          errors: [{ pointer: '#/company', detail: 'Enter the company name.' }],
        }),
      ),
      PROBLEM_CONTENT_TYPE,
    );

    const error = await captureRejection(api.get(PROBLEM_PATH));

    assertProblemDetailsError(error);
    expect(error.status).toBe(400);
    expect(error.errorType).toBe('validation-error');
    expect(error.fieldErrors).toEqual([
      { pointer: '#/company', detail: 'Enter the company name.' },
    ]);
  });

  it('keeps retryAfterSeconds on a rate-limited problem', async () => {
    respondWith(
      429,
      JSON.stringify(
        buildProblem({
          type: 'https://job-tracker.example/errors/rate-limited',
          title: 'Too many requests',
          status: 429,
          retryAfterSeconds: 30,
        }),
      ),
      PROBLEM_CONTENT_TYPE,
    );

    const error = await captureRejection(api.get(PROBLEM_PATH));

    assertProblemDetailsError(error);
    expect(error.status).toBe(429);
    expect(error.problem.retryAfterSeconds).toBe(30);
  });

  it('takes the status from the HTTP response when the body status disagrees', async () => {
    respondWith(
      409,
      JSON.stringify(buildProblem({ status: 400 })),
      PROBLEM_CONTENT_TYPE,
    );

    const error = await captureRejection(api.get(PROBLEM_PATH));

    assertProblemDetailsError(error);
    expect(error.status).toBe(409);
    expect(error.problem.status).toBe(409);
  });

  it('maps a problem response whose content type differs only in case', async () => {
    respondWith(
      400,
      JSON.stringify(buildProblem()),
      'Application/Problem+JSON; charset=utf-8',
    );

    const error = await captureRejection(api.get(PROBLEM_PATH));

    assertProblemDetailsError(error);
    expect(error.errorType).toBe('validation-error');
  });

  it.each([
    ['application/json', JSON.stringify({ message: 'Internal server error' })],
    ['text/html', '<html><body>Internal server error</body></html>'],
  ])(
    'rejects a 500 with %s as the original AxiosError, not a ProblemDetailsError',
    async (contentType, body) => {
      respondWith(500, body, `${contentType}; charset=utf-8`);

      const error = await captureRejection(api.get(PROBLEM_PATH));

      expect(error).not.toBeInstanceOf(ProblemDetailsError);
      assertAxiosError(error);
      expect(error.response?.status).toBe(500);
    },
  );

  it('rejects a problem body that breaks the schema as a logged ContractError, not a ProblemDetailsError', async () => {
    const logSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
    respondWith(
      400,
      JSON.stringify({ ...buildProblem(), requestId: 7 }),
      PROBLEM_CONTENT_TYPE,
    );

    const error = await captureRejection(api.get(PROBLEM_PATH));

    expect(error).not.toBeInstanceOf(ProblemDetailsError);
    assertContractError(error);
    expect(error.endpoint).toBe('GET /problem');
    expect(error.issues).toEqual([
      {
        path: ['requestId'],
        code: 'invalid_type',
        message: expect.any(String) as unknown,
      },
    ]);
    expect(logSpy).toHaveBeenCalledOnce();
  });

  it('maps the parsed problem, so unknown keys never reach the ProblemDetailsError', async () => {
    respondWith(
      400,
      JSON.stringify({
        ...buildProblem(),
        extraTopLevel: 'new server field',
        errors: [
          {
            pointer: '#/company',
            detail: 'Enter the company name.',
            extraNested: 'new server field',
          },
        ],
      }),
      PROBLEM_CONTENT_TYPE,
    );

    const error = await captureRejection(api.get(PROBLEM_PATH));

    assertProblemDetailsError(error);
    expect(error.problem).not.toHaveProperty('extraTopLevel');
    expect(error.problem.errors?.[0]).not.toHaveProperty('extraNested');
    expect(error.fieldErrors).toEqual([
      { pointer: '#/company', detail: 'Enter the company name.' },
    ]);
  });

  it('logs the endpoint without the query string, the HTTP status and never the query value', async () => {
    const logSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
    respondWith(
      400,
      JSON.stringify({ ...buildProblem(), requestId: 7 }),
      PROBLEM_CONTENT_TYPE,
    );

    const error = await captureRejection(api.get(`${PROBLEM_PATH}?q=sentinel`));

    assertContractError(error);
    expect(logSpy).toHaveBeenCalledOnce();
    expect(logSpy).toHaveBeenCalledWith(
      'API response does not match its contract',
      expect.objectContaining({ endpoint: 'GET /problem', status: 400 }),
    );
    expect(JSON.stringify(logSpy.mock.calls)).not.toContain('sentinel');
  });

  it('rethrows a cancellation unchanged, not as a ProblemDetailsError', () => {
    const cancellation = new axios.CanceledError();

    const thrown = captureThrow(() => {
      toProblemDetailsError(cancellation);
    });

    expect(thrown).toBe(cancellation);
    expect(axios.isCancel(thrown)).toBe(true);
  });

  it('rethrows a non-axios error unchanged', () => {
    const failure = new Error('unrelated failure');

    const thrown = captureThrow(() => {
      toProblemDetailsError(failure);
    });

    expect(thrown).toBe(failure);
  });
});

/** Parses a body that must fail and returns its issues as path and code pairs. */
function rejectionIssues(
  body: unknown,
): Array<{ path: PropertyKey[]; code: string }> {
  const result = problemDetailsSchema.safeParse(body);
  expect(result.success).toBe(false);
  return (result.error?.issues ?? []).map(({ path, code }) => ({
    path,
    code,
  }));
}

describe('problemDetailsSchema', () => {
  it('accepts a full problem with field errors and retryAfterSeconds', () => {
    const problem = buildProblem({
      detail: 'Company is required.',
      errors: [{ pointer: '#/company', detail: 'Enter the company name.' }],
      retryAfterSeconds: 30,
    });

    expect(problemDetailsSchema.parse(problem)).toEqual(problem);
  });

  it('strips unknown keys at the top level and inside errors[]', () => {
    const parsed = problemDetailsSchema.parse({
      ...buildProblem(),
      extraTopLevel: 'new server field',
      errors: [
        {
          pointer: '#/company',
          detail: 'Enter the company name.',
          extraNested: 'new server field',
        },
      ],
    });

    expect(parsed).toEqual(
      buildProblem({
        errors: [{ pointer: '#/company', detail: 'Enter the company name.' }],
      }),
    );
  });

  it('rejects a body that is not an object at the root', () => {
    expect(rejectionIssues('Something broke')).toEqual([
      { path: [], code: 'invalid_type' },
    ]);
  });

  it('rejects a body without status', () => {
    const withoutStatus: Partial<ProblemDetails> = buildProblem();
    delete withoutStatus.status;

    expect(rejectionIssues(withoutStatus)).toEqual([
      { path: ['status'], code: 'invalid_type' },
    ]);
  });

  it.each([
    [
      'errors is not an array',
      { errors: '#/company: required' },
      ['errors'],
      'invalid_type',
    ],
    [
      'an errors item has no string pointer',
      { errors: [{ detail: 'Enter the company name.' }] },
      ['errors', 0, 'pointer'],
      'invalid_type',
    ],
    ['detail is not a string', { detail: 42 }, ['detail'], 'invalid_type'],
    [
      'requestId is not a string',
      { requestId: 7 },
      ['requestId'],
      'invalid_type',
    ],
    [
      'retryAfterSeconds is negative',
      { retryAfterSeconds: -1 },
      ['retryAfterSeconds'],
      'too_small',
    ],
    [
      'retryAfterSeconds is fractional',
      { retryAfterSeconds: 1.5 },
      ['retryAfterSeconds'],
      'invalid_type',
    ],
  ])(
    'rejects a body whose %s',
    (_label, overrides, expectedPath, expectedCode) => {
      expect(rejectionIssues({ ...buildProblem(), ...overrides })).toEqual([
        { path: expectedPath, code: expectedCode },
      ]);
    },
  );
});

describe('ProblemDetailsError', () => {
  it('uses detail as the message', () => {
    expect(
      new ProblemDetailsError(buildProblem({ detail: 'Company is required.' }))
        .message,
    ).toBe('Company is required.');
  });

  it('uses title as the message when there is no detail', () => {
    expect(new ProblemDetailsError(buildProblem()).message).toBe(
      'Validation failed',
    );
  });

  it('has no field errors when the problem lists none', () => {
    const error = new ProblemDetailsError(buildProblem());

    expect(error.fieldErrors).toEqual([]);
  });

  it.each([
    [
      'a trailing slash after the last segment',
      'https://job-tracker.example/errors/validation-error/',
      'validation-error',
    ],
    [
      'a URI with a path segment and no trailing slash',
      'https://job-tracker.example/errors/application-not-found',
      'application-not-found',
    ],
    [
      'a URI without a path segment, which falls back to the whole type',
      'https://job-tracker.example',
      'https://job-tracker.example',
    ],
    [
      'a URI with only a root slash, which falls back to the whole type',
      'https://job-tracker.example/',
      'https://job-tracker.example/',
    ],
  ])(
    'extracts the error type slug from %s',
    (_label, type, expectedErrorType) => {
      const error = new ProblemDetailsError(buildProblem({ type }));

      expect(error.errorType).toBe(expectedErrorType);
    },
  );
});
