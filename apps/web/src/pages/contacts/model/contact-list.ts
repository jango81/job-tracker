import type { ContactListItem } from '@/entities/application';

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
 * Otherwise the first contact is shown when `fallbackToFirst` is set (two-pane mode, where a panel
 * always has a contact), and nothing is shown when it is not. `sorted` must be in the order of
 * `sortContacts`.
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
