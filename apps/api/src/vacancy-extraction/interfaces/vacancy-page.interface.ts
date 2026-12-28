import type { JobPosting } from './job-posting.interface.js';

/**
 * Content of a web page that may hold a vacancy. All values are plain text written by
 * the owner of the page: they are untrusted and limited only by the size of the page.
 */
export interface VacancyPage {
  /** Text of `<title>`. */
  readonly title: string | null;
  /** Site name from `og:site_name`. */
  readonly siteName: string | null;
  /** Visible text, one block element per line. Empty when there is none. */
  readonly text: string;
  /** Declared vacancy; `null` when the page declares none or more than one. */
  readonly jobPosting: JobPosting | null;
}
