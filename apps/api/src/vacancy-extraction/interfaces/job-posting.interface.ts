/**
 * Vacancy data that the page itself declares as schema.org `JobPosting`. All values are
 * plain text without markup, and at least one of them, not counting `logoUrl`, is
 * present. They are untrusted and not shortened.
 */
export interface JobPosting {
  readonly title: string | null;
  /** Name of `hiringOrganization`; it may be a recruiting agency. */
  readonly companyName: string | null;
  /** Lines are separated with a line break. */
  readonly description: string | null;
  /**
   * Raw `logo` of `hiringOrganization`: may be relative or not a URL at all. Never a
   * `data:` URL and at most 2048 characters.
   */
  readonly logoUrl: string | null;
}
