import type { ContactListItem } from '../api/contact-list.schema';

/** Names compare without case and accents, and numbers in a name compare by value ("Anna 2" before "Anna 10"). */
const nameCollator = new Intl.Collator('en', {
  sensitivity: 'base',
  numeric: true,
});

function compareIds(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/**
 * The contacts in name order. A tie (two contacts with the same name) is broken by id, so the order
 * does not change between two loads. The input is not changed.
 */
export function sortContacts(
  items: readonly ContactListItem[],
): ContactListItem[] {
  return [...items].sort(
    (a, b) => nameCollator.compare(a.name, b.name) || compareIds(a.id, b.id),
  );
}
