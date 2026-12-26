import type { ContactListItem } from '@/entities/application';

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

/** The number of distinct applications the contacts are linked to. */
export function countApplications(items: readonly ContactListItem[]): number {
  return new Set(items.map((item) => item.application.id)).size;
}

/**
 * The header line: "1 person across 1 application", "2 people across 3 applications". Zero takes the
 * plural form, as in English "0 people".
 */
export function describeSubtitle(people: number, applications: number): string {
  const personWord = people === 1 ? 'person' : 'people';
  const applicationWord = applications === 1 ? 'application' : 'applications';
  return `${people} ${personWord} across ${applications} ${applicationWord}`;
}

/**
 * The contact the detail panel shows. The contact named by `selectedId` wins when it is in the list.
 * Otherwise the first contact is shown when `fallbackToFirst` is set (desktop, where a panel always
 * has a contact), and nothing is shown when it is not. `sorted` must be in the order of `sortContacts`.
 */
export function pickSelectedContact(
  sorted: readonly ContactListItem[],
  selectedId: string | null,
  fallbackToFirst: boolean,
): ContactListItem | undefined {
  const named = sorted.find((item) => item.id === selectedId);
  if (named !== undefined) return named;
  return fallbackToFirst ? sorted[0] : undefined;
}
