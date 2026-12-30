import { PAGE_IMAGE_LIMITS } from './page.constants.js';

/** An image embedded in the page itself, which is never kept. */
const DATA_URL = /^data:/i;

/**
 * Takes the image values that are kept from a page. Every result is a copy: the parsers give
 * slices of the decoded page, and V8 keeps the whole page, a few MiB, in memory for as long
 * as one slice of it lives, which here is for the whole model call.
 */
export class ImageValueReader {
  /**
   * @param value - Untrusted attribute or JSON-LD value.
   * @returns The trimmed URL, which may be relative, or `null` when it is not a string, is
   * empty, is a `data:` URL or is too long. A URL is never cut: a cut one is another address.
   */
  readSource(value: unknown): string | null {
    if (typeof value !== 'string') {
      return null;
    }
    const source = value.trim();
    return source === '' ||
      source.length > PAGE_IMAGE_LIMITS.maxUrlLength ||
      DATA_URL.test(source)
      ? null
      : this.copy(source);
  }

  /**
   * @param value - Untrusted `alt` or `title`.
   * @returns The trimmed start of the text, or `null` when it is empty.
   */
  readLabel(value = ''): string | null {
    const label = value.trim().slice(0, PAGE_IMAGE_LIMITS.maxTextLength);
    return label === '' ? null : this.copy(label);
  }

  /** UTF-16 keeps lone surrogates as they are. */
  private copy(value: string): string {
    return Buffer.from(value, 'utf16le').toString('utf16le');
  }
}
