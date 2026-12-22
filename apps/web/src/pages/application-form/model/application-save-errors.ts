import {
  ContractError,
  isNetworkFailure,
  ProblemDetailsError,
  SessionEndedError,
  toErrorLogContext,
} from '@/shared/api';
import { logger } from '@/shared/lib';

/** Create posts a new application; edit patches a saved one. */
export type SaveMode = 'create' | 'edit';

/** The form fields a server error can land on. */
export type SaveFieldName =
  | 'company'
  | 'role'
  | 'vacancyUrl'
  | 'stage'
  | 'nextStepLabel'
  | 'nextStepDate'
  | 'notes';

export interface SaveFieldError {
  field: SaveFieldName;
  message: string;
}

/**
 * What the form shows for a failed save. Each field error goes on its field. `alert` is one
 * message above the form, for the problems no field can show.
 */
export interface SaveFailure {
  fields: SaveFieldError[];
  alert?: string;
}

const SAVE_FAILED_MESSAGE = 'We could not save the application. Try again.';
const SOME_DETAILS_MESSAGE =
  'Some details could not be accepted. Check the form and try again.';
const NOT_FOUND_MESSAGE =
  'This application no longer exists. It may have been deleted.';
const RATE_LIMITED_MESSAGE = 'Too many requests. Wait a minute and try again.';
const NETWORK_MESSAGE =
  'Could not reach the server. Check your connection and try again.';

/** Our own texts per field. The server detail names internal properties, so it is not shown. */
const FIELD_MESSAGES: Readonly<Record<SaveFieldName, string>> = {
  company: 'Check the company name and try again.',
  role: 'Check the role title and try again.',
  vacancyUrl:
    'Use a link with a full public address, such as https://example.com/job.',
  stage: 'Choose a stage from the list.',
  nextStepLabel: 'Check the next step and try again.',
  nextStepDate: 'Check the next step date and time and try again.',
  notes: 'Check the notes and try again.',
};

/** The order of the form, top to bottom: the first invalid field in this order gets the focus. */
const FIELD_ORDER: readonly SaveFieldName[] = [
  'company',
  'role',
  'vacancyUrl',
  'stage',
  'nextStepLabel',
  'nextStepDate',
  'notes',
];

/** The body pointers of the API that name a form field. */
const FIELD_BY_POINTER: Readonly<Record<string, SaveFieldName>> = {
  '#/company': 'company',
  '#/role': 'role',
  '#/vacancyUrl': 'vacancyUrl',
  '#/nextStepLabel': 'nextStepLabel',
  '#/nextStepAt': 'nextStepDate',
  '#/notes': 'notes',
  '#/status': 'stage',
};

function alertOnly(message: string): SaveFailure {
  return { fields: [], alert: message };
}

/** The form field a pointer names in this mode, or undefined when no field shows it. */
function fieldFor(pointer: string, mode: SaveMode): SaveFieldName | undefined {
  if (!Object.hasOwn(FIELD_BY_POINTER, pointer)) {
    return undefined;
  }
  const field = FIELD_BY_POINTER[pointer];
  // The edit form has no stage field: a move changes the stage, so a status error names no field.
  return field === 'stage' && mode === 'edit' ? undefined : field;
}

/**
 * Maps a failed save to what the form shows. It branches on the HTTP status and the problem
 * `errorType`, never on the server text. It is pure: the form calls it during render and on error,
 * and the logging is separate.
 */
export function describeSaveFailure(
  error: unknown,
  mode: SaveMode,
): SaveFailure {
  if (isNetworkFailure(error)) {
    return alertOnly(NETWORK_MESSAGE);
  }
  if (!(error instanceof ProblemDetailsError)) {
    return alertOnly(SAVE_FAILED_MESSAGE);
  }
  const { status, errorType } = error;

  if (status === 400 && errorType === 'validation-error') {
    return describeValidationFailure(error, mode);
  }
  if (
    status === 404 &&
    errorType === 'application-not-found' &&
    mode === 'edit'
  ) {
    return alertOnly(NOT_FOUND_MESSAGE);
  }
  if (status === 429 && errorType === 'rate-limited') {
    return alertOnly(RATE_LIMITED_MESSAGE);
  }
  return alertOnly(SAVE_FAILED_MESSAGE);
}

/**
 * Puts each matched pointer on its field, once per field, in form order. A pointer that names no
 * field adds the mixed alert when other pointers did land on fields, and the could-not-save alert
 * when none did.
 */
function describeValidationFailure(
  error: ProblemDetailsError,
  mode: SaveMode,
): SaveFailure {
  const matched = new Set<SaveFieldName>();
  let unmatched = 0;
  for (const problem of error.fieldErrors) {
    const field = fieldFor(problem.pointer, mode);
    if (field) {
      matched.add(field);
    } else {
      unmatched += 1;
    }
  }

  const fields = FIELD_ORDER.filter((field) => matched.has(field)).map(
    (field) => ({ field, message: FIELD_MESSAGES[field] }),
  );
  if (fields.length === 0) {
    return alertOnly(SAVE_FAILED_MESSAGE);
  }
  return unmatched > 0 ? { fields, alert: SOME_DETAILS_MESSAGE } : { fields };
}

/**
 * Logs a save failure that is not a client mistake: a network error, a 5xx answer or any other
 * value. A 4xx problem is expected, a `ContractError` is logged by the parser, and a
 * `SessionEndedError` is a normal sign-out. Call it once per failed request, from the mutation's
 * `onError`. The error object is never logged, only the fields `toErrorLogContext` picks.
 */
export function logUnexpectedSaveFailure(error: unknown, mode: SaveMode): void {
  if (error instanceof ProblemDetailsError && error.status < 500) {
    return;
  }
  if (error instanceof ContractError || error instanceof SessionEndedError) {
    return;
  }
  logger.error('application save failed', {
    mode,
    ...toErrorLogContext(error),
  });
}

/**
 * Logs how many pointers of a 400 the form could not put on a field. Only the count is logged,
 * never the pointers or their details. Call it once per failed request, from the mutation's
 * `onError`.
 */
export function logUnmappedSavePointers(error: unknown, mode: SaveMode): void {
  if (
    !(error instanceof ProblemDetailsError) ||
    error.status !== 400 ||
    error.errorType !== 'validation-error'
  ) {
    return;
  }
  const unmatchedCount = error.fieldErrors.filter(
    (problem) => fieldFor(problem.pointer, mode) === undefined,
  ).length;
  if (unmatchedCount > 0) {
    logger.warn('application save pointer not mapped', {
      mode,
      unmatchedCount,
    });
  }
}
