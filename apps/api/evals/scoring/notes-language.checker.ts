/** Characters with a meaning in a regular expression, escaped before a stem is put into one. */
const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/g;

/**
 * Finds words of the page language in the raw notes. A stem matches at the start of a word, so
 * `kokemu` finds `kokemusta` but not `sivukokemu` (the stem is inside another word). Letters are
 * Unicode letters, so `ä` and `ö` belong to a word. The match ignores case.
 */
export class NotesLanguageChecker {
  /**
   * @param notes - Raw notes of one run.
   * @param stems - Word starts in the page language. Empty means nothing to check.
   * @returns The distinct words of the notes that start with a stem, as written in the notes,
   * in the order they first appear.
   */
  findWords(notes: string, stems: readonly string[]): string[] {
    if (stems.length === 0) {
      return [];
    }
    const pattern = this.patternOf(stems);
    const found = [...notes.normalize('NFC').matchAll(pattern)].map(
      (match) => match[0],
    );
    const firstByLowerCase = new Map<string, string>();
    for (const word of found) {
      const key = word.toLowerCase();
      if (!firstByLowerCase.has(key)) {
        firstByLowerCase.set(key, word);
      }
    }
    return [...firstByLowerCase.values()];
  }

  /** One pattern for every stem: a letter-free boundary, a stem, then the rest of the word. */
  private patternOf(stems: readonly string[]): RegExp {
    const alternatives = stems
      .map((stem) => this.escape(stem.normalize('NFC')))
      .join('|');
    return new RegExp(`(?<!\\p{L})(?:${alternatives})\\p{L}*`, 'giu');
  }

  private escape(text: string): string {
    return text.replace(REGEX_SPECIAL, '\\$&');
  }
}
