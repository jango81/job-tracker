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

const GENERIC_MESSAGE: AuthAlertMessage = {
  title: 'Something went wrong. Check your connection and try again.',
};

const GENERIC: AuthFailure = { kind: 'alert', ...GENERIC_MESSAGE };

/** The field pointers the API uses for the two credentials. */
const FIELD_BY_POINTER: Readonly<Record<string, 'email' | 'password'>> = {
  '#/email': 'email',
  '#/password': 'password',
};

/**
 * Maps a failed auth request to the message the form shows. It branches on the HTTP status and the
 * problem `errorType` together, never on the server text, except the detail of a field error. A
 * known status with an unexpected `errorType` gets the generic message. It is pure: no logging
 * here, because the form calls it during render.
 */
export function describeAuthFailure(
  error: unknown,
  mode: AuthMode,
): AuthFailure {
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
  return GENERIC;
}

/**
 * Puts each field problem on its field. A problem whose pointer names no form field cannot be shown
 * on a field, so the form also gets the generic alert for it.
 */
function describeValidationFailure(error: ProblemDetailsError): AuthFailure {
  const fields: { name: 'email' | 'password'; message: string }[] = [];
  let unmatched = 0;
  for (const problem of error.fieldErrors) {
    const name = FIELD_BY_POINTER[problem.pointer];
    if (name) {
      fields.push({ name, message: problem.detail });
    } else {
      unmatched += 1;
    }
  }
  if (fields.length === 0) {
    return GENERIC;
  }
  return unmatched > 0
    ? { kind: 'fields', fields, alert: GENERIC_MESSAGE }
    : { kind: 'fields', fields };
}

/**
 * Logs a failure the form could not map to a known problem: a network error or any other value.
 * A `ContractError` and a `ProblemDetailsError` are not logged here. The contract error is logged
 * by the parser, and a problem is an expected answer. Call it once per failed request, from the
 * mutation's `onError`. The error object is never logged: it holds the request body (the password).
 */
export function logUnexpectedAuthFailure(error: unknown, mode: AuthMode): void {
  if (error instanceof ProblemDetailsError || error instanceof ContractError) {
    return;
  }
  logger.error('authentication request failed', {
    mode,
    errorName: error instanceof Error ? error.name : typeof error,
  });
}
