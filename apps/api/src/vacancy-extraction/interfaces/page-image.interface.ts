/**
 * Attributes of one visible `<img>`. All values are raw text written by the owner of the
 * page: they are untrusted, trimmed and limited in length. A source is never a `data:` URL
 * and may be relative. At least one of `dataSrc` and `src` is present.
 */
export interface PageImage {
  /** `data-src`, used by pages that load images lazily. */
  readonly dataSrc: string | null;
  readonly src: string | null;
  readonly alt: string | null;
  readonly title: string | null;
}
