import type { CreateRecruiterContactBody } from '@/entities/application';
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
 * The `POST` body of a valid form. The values are the ones the schema parsed: trimmed, and the note as
 * typed, or `null` when it is blank.
 */
export function toCreateContactBody(
  values: ContactFormValues,
): CreateRecruiterContactBody {
  return {
    name: values.name,
    email: orNull(values.email),
    phone: orNull(values.phone),
    profileUrl: orNull(values.profileUrl),
    note: values.note.trim() === '' ? null : values.note,
  };
}
