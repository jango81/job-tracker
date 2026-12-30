import type { PageImage } from '../../interfaces/page-image.interface.js';

/** What `HtmlContentExtractor` takes from an HTML document. */
export interface HtmlContent {
  readonly title: string | null;
  readonly siteName: string | null;
  /** Visible text, one block element per line. */
  readonly text: string;
  /** Raw content of every `application/ld+json` script. */
  readonly jsonLd: readonly string[];
  /** The first visible images that have a usable source, in page order. */
  readonly images: readonly PageImage[];
  /** Whether the input had at least one element, so it was not plain text. */
  readonly hasMarkup: boolean;
}
