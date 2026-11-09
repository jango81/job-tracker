/** One row of the grouped contact count of a board: an application and its contacts. */
export interface ContactCountRow {
  /** Id of an application of the user that has at least one contact. */
  readonly applicationId: string;
  /** Number of contacts of that application; an integer (`COUNT(*)::int`). */
  readonly contactCount: number;
}
