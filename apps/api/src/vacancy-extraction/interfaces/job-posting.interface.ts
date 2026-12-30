/**
 * Vacancy data that the page itself declares as schema.org `JobPosting`. All values are
 * plain text without markup, and at least one of them is present. They are untrusted
 * and not shortened.
 */
export interface JobPosting {
  readonly title: string | null;
  /** Name of `hiringOrganization`; it may be a recruiting agency. */
  readonly companyName: string | null;
  /** Lines are separated with a line break. */
  readonly description: string | null;
}
