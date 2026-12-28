/** Combining marks, removed after decomposition so that `Ō` matches `O`. */
const COMBINING_MARK = /\p{M}+/gu;

/** Punctuation, symbols and whitespace: each run becomes one space. Linear. */
const SEPARATOR_RUN = /[\p{P}\p{S}\s]+/gu;

/**
 * Compares texts the way the eval judges them: Unicode-normalised, case-insensitive, with
 * punctuation and spacing collapsed. Whole words only, so `Oy` is not found in `Oyster`.
 * It is written separately from the production grounding on purpose, so the eval does not
 * grade the production code with its own rule.
 */
export class TextMatcher {
  /** NFKD, marks removed, lower case, separators collapsed to one space, trimmed. */
  normalize(value: string): string {
    return value
      .normalize('NFKD')
      .replace(COMBINING_MARK, '')
      .toLowerCase()
      .replace(SEPARATOR_RUN, ' ')
      .trim();
  }

  /**
   * @param actual - A value of the draft, or `null`.
   * @param expected - The expected value, or `null` when the field must be empty.
   * @returns `true` when both are `null`, or both normalise to the same text.
   */
  sameValue(actual: string | null, expected: string | null): boolean {
    if (actual === null || expected === null) {
      return actual === expected;
    }
    return this.normalize(actual) === this.normalize(expected);
  }

  /**
   * @param haystack - The text to search.
   * @param needle - The words to find.
   * @returns `true` when the normalised needle appears as whole words in the normalised text.
   */
  containsWholeWords(haystack: string, needle: string): boolean {
    const words = this.normalize(needle);
    if (words === '') {
      return false;
    }
    return ` ${this.normalize(haystack)} `.includes(` ${words} `);
  }
}
