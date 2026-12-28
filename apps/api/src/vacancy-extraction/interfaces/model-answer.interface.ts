/**
 * The answer the model is asked to give. Every value is still untrusted text: it is checked
 * against the page and cleaned before it becomes a draft.
 */
export interface ModelAnswer {
  /** `true` only when the page offers exactly one job opening. */
  readonly isVacancy: boolean;

  /** Hiring employer as written on the page, or `null`. */
  readonly company: string | null;

  /** Job title as written on the page, or `null`. */
  readonly role: string | null;

  /** Plain-text facts from the page, or `null`. */
  readonly notes: string | null;
}
