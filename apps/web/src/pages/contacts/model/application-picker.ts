import {
  CONTACT_LIMITS,
  matchesApplicationQuery,
  type ApplicationStatus,
  type Board,
  type BoardCard,
} from '@/entities/application';

/** An application the contact picker lists: a board card with the stage it is in. */
export interface PickerApplication extends BoardCard {
  status: ApplicationStatus;
}

/** The applications of the board: in stage order, and in the board's order within a stage. */
export function listApplications(board: Board): PickerApplication[] {
  return board.columns.flatMap((column) =>
    column.cards.map((card) => ({ ...card, status: column.status })),
  );
}

/** The applications the text matches, by the board's rule. Blank text matches all of them. */
export function filterApplications(
  applications: readonly PickerApplication[],
  query: string,
): PickerApplication[] {
  return applications.filter((application) =>
    matchesApplicationQuery(application, query),
  );
}

/** Whether the application has as many contacts as one may have, so none can be added. */
export function isContactLimitReached(
  application: Pick<BoardCard, 'contactCount'>,
): boolean {
  return application.contactCount >= CONTACT_LIMITS.maxPerApplication;
}
