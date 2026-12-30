/**
 * Vacancy data that the page itself declares as schema.org `JobPosting`. The text values
 * are plain text without markup, and at least one of them is present. They are untrusted
 * and not shortened.
 */
export interface JobPosting {
  readonly title: string | null;
  /** Name of `hiringOrganization`; it may be a recruiting agency. */
  readonly companyName: string | null;
  /** Lines are separated with a line break. */
  readonly description: string | null;
  /**
   * Untrusted source link of the employer's logo on the page, from `hiringOrganization.logo`,
   * as an absolute http or https address resolved against the final page address. It is data
   * only and never goes to the model. `null` when the page gives none or it is not an http(s)
   * link. Not the public address of a stored logo.
   */
  readonly logoLink: string | null;
}
