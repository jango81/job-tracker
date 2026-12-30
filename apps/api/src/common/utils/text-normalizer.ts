import { Injectable } from '@nestjs/common';

/** Combining marks. Removed before and after decomposition, so a long run never reaches NFKD. */
const COMBINING_MARK = /\p{M}+/gu;

/** Punctuation, symbols and whitespace: each run becomes one space. Linear. */
const SEPARATOR_RUN = /[\p{P}\p{S}\s]+/gu;

/**
 * Brings a name or a model value into one comparable form: lowercase, without diacritics,
 * with punctuation and whitespace collapsed to single spaces. Page grounding and company name
 * matching both use it, so they always agree on what counts as the same text.
 */
@Injectable()
export class TextNormalizer {
  /**
   * Removes combining marks, decomposes, removes the marks the decomposition produced, lower-
   * cases and collapses separators. Marks go first so that a long run never reaches NFKD, which
   * is slow on such runs.
   *
   * @param value - Any text, such as a company name from a page or from a draft.
   * @returns The normalised text without surrounding spaces; empty when nothing else is left.
   */
  normalize(value: string): string {
    return value
      .replace(COMBINING_MARK, '')
      .normalize('NFKD')
      .replace(COMBINING_MARK, '')
      .toLowerCase()
      .replace(SEPARATOR_RUN, ' ')
      .trim();
  }
}
