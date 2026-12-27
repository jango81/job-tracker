import type { ContactListItem } from '../api/contact-list.schema';
import { findMatchRanges } from './match-application-query';

/**
 * The texts a contact is searched by, in the order they are joined: the name, the company of its
 * application, and the email. A contact without an email has an empty last text. The search
 * and the marks in its results read the same texts, so they agree.
 */
export function contactSearchFields(contact: ContactListItem): string[] {
  return [contact.name, contact.application.company, contact.email ?? ''];
}

/**
 * Whether a contact matches the search text. The fields are joined with a space, as the board
 * joins the company and the role, so the same rule applies: the text is trimmed and matched as a
 * case-insensitive substring. Blank text matches every contact.
 */
export function matchesContactQuery(
  contact: ContactListItem,
  query: string,
): boolean {
  if (query.trim() === '') return true;
  return (
    findMatchRanges(contactSearchFields(contact).join(' '), query).length > 0
  );
}
