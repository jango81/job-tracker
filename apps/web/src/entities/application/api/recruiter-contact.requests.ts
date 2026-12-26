import { api, parseResponse } from '@/shared/api';
import {
  recruiterContactSchema,
  type RecruiterContact,
} from './recruiter-contact.schema';

/**
 * The fields of a contact body. Optional fields are `null` when empty; the API trims them, rejects
 * a blank email, phone or link, and turns a blank note into `null`.
 */
export interface RecruiterContactFields {
  name: string;
  email: string | null;
  phone: string | null;
  profileUrl: string | null;
  note: string | null;
}

/** `POST` body: every field, with the name required. */
export type CreateRecruiterContactBody = RecruiterContactFields;

/**
 * `PATCH` body: an omitted field stays as it is, and `null` clears an optional one. The name cannot
 * be cleared, so it is never `null`.
 */
export type UpdateRecruiterContactBody = Partial<
  Omit<RecruiterContactFields, 'name'>
> & { name?: string };

/** Adds a contact to an application; the answer is the new contact (201). */
export async function createRecruiterContact(
  applicationId: string,
  body: CreateRecruiterContactBody,
): Promise<RecruiterContact> {
  const res = await api.post(
    `/applications/${encodeURIComponent(applicationId)}/contacts`,
    body,
  );
  return parseResponse(
    recruiterContactSchema,
    res.data,
    'POST /applications/:id/contacts',
  );
}

/** Changes the given fields of a contact; the answer is the whole contact. */
export async function updateRecruiterContact(
  applicationId: string,
  contactId: string,
  body: UpdateRecruiterContactBody,
): Promise<RecruiterContact> {
  const res = await api.patch(
    `/applications/${encodeURIComponent(applicationId)}/contacts/${encodeURIComponent(contactId)}`,
    body,
  );
  return parseResponse(
    recruiterContactSchema,
    res.data,
    'PATCH /applications/:id/contacts/:contactId',
  );
}

/** Deletes a contact; the answer has no body (204). */
export async function deleteRecruiterContact(
  applicationId: string,
  contactId: string,
): Promise<void> {
  await api.delete(
    `/applications/${encodeURIComponent(applicationId)}/contacts/${encodeURIComponent(contactId)}`,
  );
}
