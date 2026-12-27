import { http, HttpResponse, type HttpHandler } from 'msw';
import type {
  ContactList,
  ContactListItem,
} from '../../../src/entities/application/api/contact-list.schema';
import { buildContact } from './application';
import type { RequestObserver } from './auth';

/**
 * Contact list handlers and fixtures for MSW. Every response matches
 * `apps/api/src/applications/dto/contact-list-response.dto.ts`, so a fixture fails the same zod
 * schema as a real response would.
 *
 * `instance` is the request path without the query, as the API sends it (`/api/v1/...`).
 */

export const CONTACT_LIST_URL = '/api/v1/contacts';

/** The application a fixture contact belongs to unless the test names another one. */
const DEFAULT_APPLICATION: ContactListItem['application'] = {
  id: '40000000-0000-4000-8000-000000000001',
  company: 'Acme Corp',
  role: 'Backend Developer',
  status: 'applied',
};

/**
 * A contact list item: a recruiter contact with its application summary. The application fields
 * default to `DEFAULT_APPLICATION`; a test passes `application` to link the contact to another one.
 */
export function buildContactListItem(
  overrides: Partial<Omit<ContactListItem, 'application'>> & {
    application?: Partial<ContactListItem['application']>;
  } = {},
): ContactListItem {
  const { application, ...contact } = overrides;
  return {
    ...buildContact(contact),
    application: { ...DEFAULT_APPLICATION, ...application },
  };
}

/** The contact list answer: the items in the order given, oldest first as the API sends them. */
export function buildContactList(items: ContactListItem[] = []): ContactList {
  return { items };
}

/** Answers `GET /contacts` with the given list. */
export function contactsReturns(
  list: ContactList,
  onRequest?: RequestObserver,
): HttpHandler {
  return http.get(CONTACT_LIST_URL, async ({ request }) => {
    await onRequest?.(request);
    return HttpResponse.json(list);
  });
}
