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
 * Writes the contacts of the cached detail, and sets the contact count of the board card to the length
 * of the list. A detail that answered not found is left alone, so a deleted application does not come
 * back. Nothing is written without a cached detail: the reload after the write corrects the board.
 */
function writeContacts(
  queryClient: QueryClient,
  applicationId: string,
  contacts: readonly RecruiterContact[],
): void {
  patchCachedApplication(queryClient, applicationId, {
    contacts: [...contacts],
  });
  patchCachedCard(queryClient, applicationId, {
    contactCount: contacts.length,
  });
}

/** The cached contacts of the application, or undefined when no detail is cached or it is gone. */
function cachedContacts(
  queryClient: QueryClient,
  applicationId: string,
): readonly RecruiterContact[] | undefined {
  if (isApplicationNotFound(queryClient, applicationId)) return undefined;
  return queryClient.getQueryData<ApplicationDetail>(
    applicationKeys.detail(applicationId),
  )?.contacts;
}

/**
 * Writes a saved new contact into the cached detail, in the API's order. Without a cached detail nothing
 * is written.
 */
export function addContactToCache(
  queryClient: QueryClient,
  applicationId: string,
  contact: RecruiterContact,
): void {
  const contacts = cachedContacts(queryClient, applicationId);
  if (contacts === undefined) return;
  writeContacts(queryClient, applicationId, insertContact(contacts, contact));
}

/**
 * Writes a saved edit into the cached detail. The contact is replaced only while it is still in the
 * list: a contact that was deleted meanwhile is not brought back, and the list stays as it is.
 */
export function replaceContactInCache(
  queryClient: QueryClient,
  applicationId: string,
  contact: RecruiterContact,
): void {
  const contacts = cachedContacts(queryClient, applicationId);
  if (contacts === undefined) return;
  if (!contacts.some((other) => other.id === contact.id)) return;
  writeContacts(queryClient, applicationId, insertContact(contacts, contact));
}

/** Whether the contact is in the cached list. False without a cached list. */
export function isContactListed(
  queryClient: QueryClient,
  applicationId: string,
  contactId: string,
): boolean {
  return (
    cachedContacts(queryClient, applicationId)?.some(
      (contact) => contact.id === contactId,
    ) ?? false
  );
}

/**
 * Takes a contact out of the cached list at once, and sets the board count to the new length. Returns the
 * contact taken, or null when it was not in the list (or nothing is cached), so a failure has nothing to put
 * back.
 */
export function takeContactFromCache(
  queryClient: QueryClient,
  applicationId: string,
  contactId: string,
): RecruiterContact | null {
  const contacts = cachedContacts(queryClient, applicationId);
  if (contacts === undefined) return null;
  const taken = contacts.find((contact) => contact.id === contactId) ?? null;
  // The count is written even when nothing is taken: the board may have loaded a count of its own.
  writeContacts(
    queryClient,
    applicationId,
    taken === null
      ? contacts
      : contacts.filter((contact) => contact.id !== contactId),
  );
  return taken;
}

/**
 * Puts a contact back into the cached list, in the API's order, after a failed delete. The rest of the
 * list is taken as it is now, so a write made meanwhile stays, and a contact that is already listed is not
 * added twice.
 */
export function restoreContactInCache(
  queryClient: QueryClient,
  applicationId: string,
  contact: RecruiterContact,
): void {
  const contacts = cachedContacts(queryClient, applicationId);
  if (contacts === undefined) return;
  // A contact already listed is not added twice; the count is written in both cases.
  const listed = contacts.some((other) => other.id === contact.id);
  writeContacts(
    queryClient,
    applicationId,
    listed ? contacts : insertContact(contacts, contact),
  );
}
