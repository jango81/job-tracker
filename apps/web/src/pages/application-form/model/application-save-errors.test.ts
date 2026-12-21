import { AxiosError } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ContractError,
  ProblemDetailsError,
  SessionEndedError,
  type FieldProblem,
  type ProblemDetails,
} from '@/shared/api';
import {
  describeSaveFailure,
  logUnexpectedSaveFailure,
  logUnmappedSavePointers,
} from './application-save-errors';

const SAVE_FAILED = 'We could not save the application. Try again.';
const SOME_DETAILS =
  'Some details could not be accepted. Check the form and try again.';
const NOT_FOUND =
  'This application no longer exists. It may have been deleted.';
const RATE_LIMITED = 'Too many requests. Wait a minute and try again.';
const NETWORK =
  'Could not reach the server. Check your connection and try again.';

const VACANCY_URL_MESSAGE =
  'Use a link with a full public address, such as https://example.com/job.';

/** A problem error as `toProblemDetailsError` builds it from an API response. */
function problem(
  status: number,
  errorType: string,
  errors?: FieldProblem[],
): ProblemDetailsError {
  const body: ProblemDetails = {
    type: `https://job-tracker.example/errors/${errorType}`,
    title: 'Problem',
    status,
    instance: '/api/v1/applications',
    requestId: 'test-request-id',
    ...(errors ? { errors } : {}),
  };
  return new ProblemDetailsError(body);
}

function validation(...pointers: string[]): ProblemDetailsError {
  return problem(
    400,
    'validation-error',
    pointers.map((pointer) => ({ pointer, detail: 'a server detail' })),
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('describeSaveFailure field pointers', () => {
  it.each([
    ['#/company', 'company', 'Check the company name and try again.'],
    ['#/role', 'role', 'Check the role title and try again.'],
    ['#/vacancyUrl', 'vacancyUrl', VACANCY_URL_MESSAGE],
    ['#/nextStepLabel', 'nextStepLabel', 'Check the next step and try again.'],
    [
      '#/nextStepAt',
      'nextStepDate',
      'Check the next step date and time and try again.',
    ],
    ['#/notes', 'notes', 'Check the notes and try again.'],
    ['#/status', 'stage', 'Choose a stage from the list.'],
  ])('maps %s in create mode to %s', (pointer, field, message) => {
    expect(describeSaveFailure(validation(pointer), 'create')).toEqual({
      fields: [{ field, message }],
    });
  });

  it.each([
    '#/company',
    '#/role',
    '#/vacancyUrl',
    '#/nextStepLabel',
    '#/nextStepAt',
    '#/notes',
  ])('maps %s the same in edit mode', (pointer) => {
    expect(
      describeSaveFailure(validation(pointer), 'edit').fields,
    ).toHaveLength(1);
  });

  it('names no field for #/status in edit mode, because the edit form has no stage', () => {
    expect(describeSaveFailure(validation('#/status'), 'edit')).toEqual({
      fields: [],
      alert: SAVE_FAILED,
    });
  });

  it.each([
    '#/userId',
    '#/position',
    '#/nextStepTime',
    '#/company/extra',
    '#/constructor',
    '#/__proto__',
    '#/toString',
    'company',
    '',
  ])('leaves the unknown or inherited pointer %j unmatched', (pointer) => {
    expect(describeSaveFailure(validation(pointer), 'create')).toEqual({
      fields: [],
      alert: SAVE_FAILED,
    });
  });

  it('gives one error per field when the server lists the pointer more than once', () => {
    const failure = describeSaveFailure(
      validation('#/company', '#/company'),
      'create',
    );

    expect(failure).toEqual({
      fields: [
        { field: 'company', message: 'Check the company name and try again.' },
      ],
    });
  });

  it('orders the field errors in form order, not in the order of the server', () => {
    const failure = describeSaveFailure(
      validation('#/notes', '#/vacancyUrl', '#/company'),
      'create',
    );

    expect(failure.fields.map((error) => error.field)).toEqual([
      'company',
      'vacancyUrl',
      'notes',
    ]);
  });

  it('shows the field messages, never the server detail', () => {
    const failure = describeSaveFailure(
      problem(400, 'validation-error', [
        { pointer: '#/vacancyUrl', detail: 'vacancyUrl must be a URL address' },
      ]),
      'create',
    );

    expect(failure.fields).toEqual([
      { field: 'vacancyUrl', message: VACANCY_URL_MESSAGE },
    ]);
  });
});

describe('describeSaveFailure alerts', () => {
  it('shows the mixed alert with the matched field errors when some pointers name no field', () => {
    expect(
      describeSaveFailure(validation('#/company', '#/userId'), 'create'),
    ).toEqual({
      fields: [
        { field: 'company', message: 'Check the company name and try again.' },
      ],
      alert: SOME_DETAILS,
    });
  });

  it('shows the could-not-save alert and no field when no pointer matches', () => {
    expect(describeSaveFailure(validation('#/userId'), 'create')).toEqual({
      fields: [],
      alert: SAVE_FAILED,
    });
  });

  it('shows the could-not-save alert for a 400 with no field errors at all', () => {
    expect(
      describeSaveFailure(problem(400, 'validation-error'), 'create'),
    ).toEqual({ fields: [], alert: SAVE_FAILED });
    expect(
      describeSaveFailure(problem(400, 'validation-error', []), 'create'),
    ).toEqual({ fields: [], alert: SAVE_FAILED });
  });

  it('shows no alert when every problem landed on a field', () => {
    const failure = describeSaveFailure(
      validation('#/company', '#/role'),
      'create',
    );

    expect(failure.alert).toBeUndefined();
    expect(failure.fields).toHaveLength(2);
  });

  it('says the application no longer exists for a 404 on edit', () => {
    expect(
      describeSaveFailure(problem(404, 'application-not-found'), 'edit'),
    ).toEqual({ fields: [], alert: NOT_FOUND });
  });

  it('shows the generic alert for a 404 on create', () => {
    expect(
      describeSaveFailure(problem(404, 'application-not-found'), 'create'),
    ).toEqual({ fields: [], alert: SAVE_FAILED });
  });

  it('asks the user to wait for a 429', () => {
    expect(describeSaveFailure(problem(429, 'rate-limited'), 'create')).toEqual(
      { fields: [], alert: RATE_LIMITED },
    );
  });

  it('asks the user to check the connection for a network failure', () => {
    expect(
      describeSaveFailure(
        new AxiosError('Network Error', 'ERR_NETWORK'),
        'create',
      ),
    ).toEqual({ fields: [], alert: NETWORK });
  });

  it.each([
    ['a 500', problem(500, 'internal-error')],
    ['a 503', problem(503, 'service-unavailable')],
    ['a 401', problem(401, 'unauthenticated')],
    ['a 400 of another type', problem(400, 'conflict')],
    ['a contract break', new ContractError('POST /applications', [])],
    ['a session that ended', new SessionEndedError()],
    ['a value that is not an error', 'boom'],
  ])('keeps the generic alert for %s', (_name, error) => {
    expect(describeSaveFailure(error, 'create')).toEqual({
      fields: [],
      alert: SAVE_FAILED,
    });
  });
});

describe('logUnexpectedSaveFailure', () => {
  it('logs a network failure once, with the mode and the error name only', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    logUnexpectedSaveFailure(
      new AxiosError('Network Error', 'ERR_NETWORK'),
      'create',
    );

    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith('application save failed', {
      mode: 'create',
      errorName: 'AxiosError',
    });
  });

  it('logs a non-problem error with its name and no message', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    logUnexpectedSaveFailure(new TypeError('secret note text'), 'edit');

    expect(consoleError).toHaveBeenCalledWith('application save failed', {
      mode: 'edit',
      errorName: 'TypeError',
    });
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(
      'secret note text',
    );
  });

  it('does not log a 4xx problem answer, which is expected', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    logUnexpectedSaveFailure(validation('#/company'), 'create');
    logUnexpectedSaveFailure(problem(404, 'application-not-found'), 'edit');
    logUnexpectedSaveFailure(problem(429, 'rate-limited'), 'create');

    expect(consoleError).not.toHaveBeenCalled();
  });

  it('logs a 5xx problem answer once, with its status and the route only', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    logUnexpectedSaveFailure(problem(500, 'internal-error'), 'create');

    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith('application save failed', {
      mode: 'create',
      errorName: 'ProblemDetailsError',
      status: 500,
      route: '/api/v1/applications',
    });
  });

  it('does not log a contract error, which the parser already logged', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    logUnexpectedSaveFailure(
      new ContractError('POST /applications', []),
      'create',
    );

    expect(consoleError).not.toHaveBeenCalled();
  });

  it('does not log a session that ended, which is a normal sign-out', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    logUnexpectedSaveFailure(new SessionEndedError(), 'create');

    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe('logUnmappedSavePointers', () => {
  it('logs a warning with the count of unmatched pointers only, once', () => {
    const consoleWarn = vi
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);

    logUnmappedSavePointers(
      validation('#/company', '#/userId', '#/constructor'),
      'create',
    );

    expect(consoleWarn).toHaveBeenCalledTimes(1);
    expect(consoleWarn).toHaveBeenCalledWith(
      'application save pointer not mapped',
      { mode: 'create', unmatchedCount: 2 },
    );
  });

  it('counts the stage pointer as unmatched in edit mode only', () => {
    const consoleWarn = vi
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);

    logUnmappedSavePointers(validation('#/status'), 'edit');

    expect(consoleWarn).toHaveBeenCalledWith(
      'application save pointer not mapped',
      { mode: 'edit', unmatchedCount: 1 },
    );
  });

  it('does not warn when every pointer is mapped', () => {
    const consoleWarn = vi
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);

    logUnmappedSavePointers(validation('#/company', '#/notes'), 'create');

    expect(consoleWarn).not.toHaveBeenCalled();
  });

  it('does not warn for other problems', () => {
    const consoleWarn = vi
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);

    logUnmappedSavePointers(problem(404, 'application-not-found'), 'edit');
    logUnmappedSavePointers(new TypeError('x'), 'create');

    expect(consoleWarn).not.toHaveBeenCalled();
  });
});
