import type { JobPosting } from './job-posting.interface.js';
import type { PageImage } from './page-image.interface.js';

/**
 * Content of a web page that may hold a vacancy. All values are plain text written by
 * the owner of the page: they are untrusted and, unless said otherwise, limited only by
 * the size of the page.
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
  /** Visible images with a usable source, at most 300, in page order. */
  readonly images: readonly PageImage[];
  /**
   * Address that answered, after redirects. It may hold personal data: the full address is
   * never logged (the host is) and it is never sent to the model.
   */
  readonly url: string;
}
