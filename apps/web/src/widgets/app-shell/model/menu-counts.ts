import type { Board } from '@/entities/application';

/** The sublabels of the page tiles in the mobile menu. */
export interface MenuSublabels {
  /** Every application, rejected ones included. */
  board: string;
  /** The recruiter contacts of all applications. */
  contacts: string;
}

/** Builds the two tile sublabels from the board. Pure: the caller decides when to show them. */
export function menuSublabels(board: Board): MenuSublabels {
  const applications = board.columns.reduce(
    (total, column) => total + column.cards.length,
    0,
  );
  const contacts = board.columns.reduce(
    (total, column) =>
      column.cards.reduce((sum, card) => sum + card.contactCount, total),
    0,
  );

  return {
    board:
      applications === 0
        ? 'No applications yet'
        : plural(applications, 'application', 'applications'),
    contacts:
      contacts === 0 ? 'No contacts yet' : plural(contacts, 'person', 'people'),
  };
}

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}
