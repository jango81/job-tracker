/**
 * A vacancy read from a page, ready to fill the application form. Every value is plain
 * single-line or multi-line text that passes `CreateApplicationDto`. At least one of
 * `company` and `role` is set; otherwise there is no draft.
 */
export interface VacancyDraft {
  /** Hiring employer, as written on the page, or `null` when not found. */
  readonly company: string | null;

  /** Job title, as written on the page, or `null` when not found. */
  readonly role: string | null;

  /** Plain-text facts from the page, at most 1500 characters, or `null` when there are none. */
  readonly notes: string | null;

  /**
   * `true` when a fact was cut, dropped for length, or left out for more than 15 items. `false`
   * when `notes` is `null`.
   */
  readonly notesShortened: boolean;
}
