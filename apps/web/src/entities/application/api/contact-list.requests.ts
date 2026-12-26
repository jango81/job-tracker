import { api, parseResponse } from '@/shared/api';
import { contactListSchema, type ContactList } from './contact-list.schema';

/** Every contact of the signed-in user, or a `ProblemDetailsError` or a `ContractError`. */
export async function fetchContacts(
  signal?: AbortSignal,
): Promise<ContactList> {
  const res = await api.get('/contacts', { signal });
  return parseResponse(contactListSchema, res.data, 'GET /contacts');
}
