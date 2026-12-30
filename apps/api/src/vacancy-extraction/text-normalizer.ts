import { Injectable } from '@nestjs/common';

/** Combining marks. Removed before and after decomposition, so a long run never reaches NFKD. */
const COMBINING_MARK = /\p{M}+/gu;

/** Punctuation, symbols and whitespace: each run becomes one space. Linear. */
const SEPARATOR_RUN = /[\p{P}\p{S}\s]+/gu;

/** Brings page text and names into one form, so that they can be compared. */
@Injectable()
export class TextNormalizer {
  /**
   * Removes combining marks, decomposes, removes the marks the decomposition produced, lower-
   * cases and collapses separators. Marks go first so that a long run never reaches NFKD, which
   * is slow on such runs.
   *
   * @param value - Any untrusted text.
   * @returns Words separated by single spaces; empty when there is no word.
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
