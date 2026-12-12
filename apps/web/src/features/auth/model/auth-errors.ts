import { ContractError, ProblemDetailsError } from '@/shared/api';
import { logger } from '@/shared/lib';
import type { AuthMode } from './useAuthenticate';

/** A message above the form. */
export interface AuthAlertMessage {
  title: string;
  text?: string;
}

/**
 * What the form shows for a failed sign-in or sign-up. An `alert` is a message above the form; a
 * `fields` failure puts each message on its field (the server pointer names the field). A `fields`
 * failure can also carry an `alert` for the parts of the answer that name no field.
 */
export type AuthFailure =
  | ({ kind: 'alert' } & AuthAlertMessage)
  | {
      kind: 'fields';
      fields: { name: 'email' | 'password'; message: string }[];
      alert?: AuthAlertMessage;
    };

/** A network error, a contract break or any other failure the form cannot explain. */
const GENERIC_MESSAGE: AuthAlertMessage = {
  title: 'Something went wrong. Check your connection and try again.',
};

/** The server answered, but the form cannot explain the answer. */
const UNEXPECTED_MESSAGE: AuthAlertMessage = {
  title: 'We could not complete the request. Try again in a moment.',
};

/** Some field problems are shown on their fields, and others name no field of this form. */
const MIXED_MESSAGE: AuthAlertMessage = {
  title:
    'Some details could not be accepted. Check the highlighted fields and try again.',
};

const GENERIC: AuthFailure = { kind: 'alert', ...GENERIC_MESSAGE };
const UNEXPECTED: AuthFailure = { kind: 'alert', ...UNEXPECTED_MESSAGE };

/** The field pointers the API uses for the two credentials. */
const FIELD_BY_POINTER: Readonly<Record<string, 'email' | 'password'>> = {
  '#/email': 'email',
  '#/password': 'password',
};

/**
 * The account load that follows a successful sign-in or sign-up (`GET /auth/me`) failed. Wrapping
 * the error keeps it apart from a wrong password: a 401 here must not read as "Email or password is
 * incorrect.". `cause` is the original error; it is never logged.
 */
export class AccountLoadError extends Error {
  constructor(cause: unknown) {
    super('The account could not be loaded after sign-in.', { cause });
    this.name = 'AccountLoadError';
  }
}

/**
 * Maps a failed auth request to the message the form shows. It branches on the HTTP status and the
 * problem `errorType` together, never on the server text, except the detail of a field error. A
 * known status with an unexpected `errorType` gets the unexpected message. It is pure: no logging
 * here, because the form calls it during render.
 */
export function describeAuthFailure(
  error: unknown,
  mode: AuthMode,
): AuthFailure {
  if (error instanceof AccountLoadError) {
    return describeAccountLoadFailure(error.cause, mode);
  }
  if (!(error instanceof ProblemDetailsError)) {
    return GENERIC;
  }
  const { status, errorType } = error;

  if (status === 400 && errorType === 'validation-error') {
    return describeValidationFailure(error);
  }
  if (status === 401 && errorType === 'unauthenticated' && mode === 'sign-in') {
    return {
      kind: 'alert',
      title: 'Email or password is incorrect.',
      text: 'Check them and try again.',
    };
  }
  if (status === 409 && errorType === 'conflict' && mode === 'sign-up') {
    return {
      kind: 'fields',
      fields: [
        {
          name: 'email',
          message: 'This email is already registered. Sign in instead.',
        },
      ],
    };
  }
  if (status === 429 && errorType === 'rate-limited') {
    return {
      kind: 'alert',
      title: 'Too many attempts. Wait a minute and try again.',
    };
  }
  if (status >= 500) {
    return {
      kind: 'alert',
      title: 'The service is temporarily unavailable. Try again in a moment.',
    };
  }
  return UNEXPECTED;
}

/**
 * The account load runs after a good credential check, so a 401 from it is not a wrong password and
 * gets the unexpected message. Rate limits, server errors and network errors keep their messages.
 */
function describeAccountLoadFailure(
  cause: unknown,
  mode: AuthMode,
): AuthFailure {
  const isOtherProblem =
    cause instanceof ProblemDetailsError &&
    cause.status !== 429 &&
    cause.status < 500;
  if (isOtherProblem) {
    return UNEXPECTED;
  }
  return describeAuthFailure(cause, mode);
}

/**
 * Puts each field problem on its field. A problem whose pointer names no form field cannot be shown
 * on a field, so the form also gets an alert for it: the mixed message when other problems did land
 * on fields, the unexpected message when none did.
 */
function describeValidationFailure(error: ProblemDetailsError): AuthFailure {
  const fields: { name: 'email' | 'password'; message: string }[] = [];
  let unmatched = 0;
  for (const problem of error.fieldErrors) {
    const name = fieldFor(problem.pointer);
    if (name) {
      fields.push({ name, message: problem.detail });
    } else {
      unmatched += 1;
    }
  }
  if (fields.length === 0) {
    return UNEXPECTED;
  }
  return unmatched > 0
    ? { kind: 'fields', fields, alert: MIXED_MESSAGE }
    : { kind: 'fields', fields };
}

function fieldFor(pointer: string): 'email' | 'password' | undefined {
  return Object.hasOwn(FIELD_BY_POINTER, pointer)
    ? FIELD_BY_POINTER[pointer]
    : undefined;
}

/** The error the request itself produced: the original one behind an account-load wrapper. */
function failureCause(error: unknown): unknown {
  return error instanceof AccountLoadError ? error.cause : error;
}

/**
 * Logs a failure the form could not map to a known problem: a network error or any other value.
 * A `ContractError` and a `ProblemDetailsError` are not logged here. The contract error is logged
 * by the parser, and a problem is an expected answer. Call it once per failed request, from the
 * mutation's `onError`. The error object is never logged: it holds the request body (the password).
 */
export function logUnexpectedAuthFailure(error: unknown, mode: AuthMode): void {
  const cause = failureCause(error);
  if (cause instanceof ProblemDetailsError || cause instanceof ContractError) {
    return;
  }
  logger.error('authentication request failed', {
    mode,
    errorName: cause instanceof Error ? cause.name : typeof cause,
  });
}

/**
 * Logs how many field pointers of a 400 the form could not put on a field. Only the count is
 * logged: the pointers and their details stay out of the log. Call it once per failed request,
 * from the mutation's `onError`.
 */
export function logUnmappedAuthPointers(error: unknown, mode: AuthMode): void {
  const cause = failureCause(error);
  if (
    !(cause instanceof ProblemDetailsError) ||
    cause.status !== 400 ||
    cause.errorType !== 'validation-error'
  ) {
    return;
  }
  const unmatchedCount = cause.fieldErrors.filter(
    (problem) => fieldFor(problem.pointer) === undefined,
  ).length;
  if (unmatchedCount > 0) {
    logger.warn('auth validation pointer not mapped', { mode, unmatchedCount });
  }
}
