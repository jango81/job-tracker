import type { QueryClient } from '@tanstack/react-query';
import {
  applicationKeys,
  isApplicationNotFound,
  patchCachedApplication,
  patchCachedCard,
  type ApplicationDetail,
  type RecruiterContact,
} from '@/entities/application';

/**
 * The contacts in the API's order: the creation time, then the id. The API sends them in this order,
 * so a contact written to the cache lands where the next load would put it.
 */
export function compareContacts(
  a: RecruiterContact,
  b: RecruiterContact,
): number {
  const byTime = Date.parse(a.createdAt) - Date.parse(b.createdAt);
  if (byTime !== 0) return byTime;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

/** The contacts with the given one inserted, or replacing the one with the same id, in the API's order. */
export function insertContact(
  contacts: readonly RecruiterContact[],
  contact: RecruiterContact,
): RecruiterContact[] {
  return contacts
    .filter((other) => other.id !== contact.id)
    .concat(contact)
    .sort(compareContacts);
}

/**
 * Writes a saved contact into the cached detail, and sets the contact count of the board card to the
 * length of the new list (not one more). Nothing is written without a cached detail: the reload after
 * the write corrects the board. A detail that answered not found is left alone, so a deleted
 * application does not come back.
 */
export function addContactToCache(
  queryClient: QueryClient,
  applicationId: string,
  contact: RecruiterContact,
): void {
  if (isApplicationNotFound(queryClient, applicationId)) return;
  const detail = queryClient.getQueryData<ApplicationDetail>(
    applicationKeys.detail(applicationId),
  );
  if (detail === undefined) return;

  const contacts = insertContact(detail.contacts, contact);
  patchCachedApplication(queryClient, applicationId, { contacts });
  patchCachedCard(queryClient, applicationId, {
    contactCount: contacts.length,
  });
}
