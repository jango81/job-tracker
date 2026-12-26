import type {
  CreateRecruiterContactBody,
  RecruiterContact,
  UpdateRecruiterContactBody,
} from '@/entities/application';
import type { ContactFormValues } from './contact-form.schema';

/** The values of a new contact before anything is typed. */
export const EMPTY_CONTACT_VALUES: ContactFormValues = {
  name: '',
  email: '',
  phone: '',
  profileUrl: '',
  note: '',
};

/** An optional field that is blank is sent as `null`, so the API stores no empty value. */
function orNull(value: string): string | null {
  return value === '' ? null : value;
}

/**
 * The normalised body of a valid form: trimmed, a blank optional field `null`, and the note as typed
 * (or `null` when blank). Add sends all of it, edit compares it with the contact.
 */
function normalisedBody(values: ContactFormValues): CreateRecruiterContactBody {
  // The schema trims already; trimming again keeps the comparison with a saved contact exact.
  return {
    name: values.name.trim(),
    email: orNull(values.email.trim()),
    phone: orNull(values.phone.trim()),
    profileUrl: orNull(values.profileUrl.trim()),
    note: values.note.trim() === '' ? null : values.note,
  };
}

/**
 * The `POST` body of a valid form. The values are the ones the schema parsed: trimmed, and the note as
 * typed, or `null` when it is blank.
 */
export function toCreateContactBody(
  values: ContactFormValues,
): CreateRecruiterContactBody {
  return normalisedBody(values);
}

/**
 * The `PATCH` body of an edit: only the fields whose normalised value differs from the contact the form
 * opened with. A blank optional field that was saved clears it (`null`). The name is never `null`. An
 * empty object means nothing changed, and nothing is sent.
 */
export function toUpdateContactBody(
  values: ContactFormValues,
  opened: RecruiterContact,
): UpdateRecruiterContactBody {
  const current = normalisedBody(values);
  const body: UpdateRecruiterContactBody = {};
  if (current.name !== opened.name) body.name = current.name;
  if (current.email !== opened.email) body.email = current.email;
  if (current.phone !== opened.phone) body.phone = current.phone;
  if (current.profileUrl !== opened.profileUrl) {
    body.profileUrl = current.profileUrl;
  }
  if (current.note !== opened.note) body.note = current.note;
  return body;
}

/** The starting values of the edit form: the saved contact, with `null` shown as blank. */
export function contactToFormValues(
  contact: RecruiterContact,
): ContactFormValues {
  return {
    name: contact.name,
    email: contact.email ?? '',
    phone: contact.phone ?? '',
    profileUrl: contact.profileUrl ?? '',
    note: contact.note ?? '',
  };
}
