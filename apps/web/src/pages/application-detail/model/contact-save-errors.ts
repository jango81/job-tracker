import { CONTACT_LIMITS } from '@/entities/application';
import { ProblemDetailsError } from '@/shared/api';
import { describeRequestFailure } from './request-failure';

/** The fields of the contact form a server error can land on. */
export type ContactFieldName =
  'name' | 'email' | 'phone' | 'profileUrl' | 'note';

/** Add creates a contact; edit changes a saved one. The two answer some problems differently. */
export type ContactSaveMode = 'add' | 'edit';

export interface ContactFieldError {
  field: ContactFieldName;
  message: string;
}

/**
 * What the form shows for a failed save. Each field error goes on its field, in form order. `alert` is
 * one message above the buttons, for the problems no field can show.
 */
export interface ContactSaveFailure {
  fields: ContactFieldError[];
  alert?: string;
}

const SAVE_FAILED_MESSAGE = "Couldn't save the contact. Try again.";
const SOME_DETAILS_MESSAGE =
  'Some details could not be accepted. Check the form and try again.';
const NOT_FOUND_MESSAGE =
  'This application no longer exists. It may have been deleted.';
const CONTACT_GONE_MESSAGE = 'This contact no longer exists.';
const LIMIT_MESSAGE = `An application can have at most ${CONTACT_LIMITS.maxPerApplication} contacts. Delete one to add another.`;

/** Our own texts per field. The server detail names internal properties, so it is never shown. */
const FIELD_MESSAGES: Readonly<Record<ContactFieldName, string>> = {
  name: 'Check the name and try again.',
  email: 'Check the email address and try again.',
  phone: 'Check the phone number and try again.',
  profileUrl:
    'Use a link with a full public address, such as https://example.com/profile.',
  note: 'Check the note and try again.',
};

/** The order of the form, top to bottom: the first field in this order gets the focus. */
const FIELD_ORDER: readonly ContactFieldName[] = [
  'name',
  'email',
  'phone',
  'profileUrl',
  'note',
];

/** The body pointers of the API that name a contact field. */
const FIELD_BY_POINTER: Readonly<Record<string, ContactFieldName>> = {
  '#/name': 'name',
  '#/email': 'email',
  '#/phone': 'phone',
  '#/profileUrl': 'profileUrl',
  '#/note': 'note',
};

function alertOnly(message: string): ContactSaveFailure {
  return { fields: [], alert: message };
}

/**
 * Maps a failed save to what the form shows. It branches on the HTTP status and the problem `errorType`,
 * never on the server text. Pure: the form calls it when the save fails; the logging is separate.
 */
export function describeContactSaveFailure(
  error: unknown,
  mode: ContactSaveMode,
): ContactSaveFailure {
  if (!(error instanceof ProblemDetailsError)) {
    return alertOnly(describeRequestFailure(error, SAVE_FAILED_MESSAGE));
  }
  const { status, errorType } = error;

  if (status === 400 && errorType === 'validation-error') {
    return describeValidationFailure(error);
  }
  if (status === 404 && errorType === 'application-not-found') {
    return alertOnly(NOT_FOUND_MESSAGE);
  }
  if (mode === 'add' && status === 409 && errorType === 'conflict') {
    return alertOnly(LIMIT_MESSAGE);
  }
  if (mode === 'edit' && status === 404 && errorType === 'resource-not-found') {
    return alertOnly(CONTACT_GONE_MESSAGE);
  }
  return alertOnly(describeRequestFailure(error, SAVE_FAILED_MESSAGE));
}

/**
 * Puts each matched pointer on its field, once per field, in form order. A pointer that names no field
 * adds the general alert; a 400 with no matched field shows the general alert alone.
 */
function describeValidationFailure(
  error: ProblemDetailsError,
): ContactSaveFailure {
  const matched = new Set<ContactFieldName>();
  let unmatched = 0;
  for (const problem of error.fieldErrors) {
    const field = Object.hasOwn(FIELD_BY_POINTER, problem.pointer)
      ? FIELD_BY_POINTER[problem.pointer]
      : undefined;
    if (field === undefined) {
      unmatched += 1;
    } else {
      matched.add(field);
    }
  }

  const fields = FIELD_ORDER.filter((field) => matched.has(field)).map(
    (field) => ({ field, message: FIELD_MESSAGES[field] }),
  );
  if (fields.length === 0 || unmatched > 0) {
    return { fields, alert: SOME_DETAILS_MESSAGE };
  }
  return { fields };
}
