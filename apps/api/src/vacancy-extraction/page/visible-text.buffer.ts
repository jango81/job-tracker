/** Marks a line break. Input characters of the same code only add a line break. */
const LINE_BREAK = '\0';

/** Collects pieces of text and joins them into clean lines. One instance per document. */
export class VisibleTextBuffer {
  private readonly pieces: string[] = [];

  /** @param text - Text with entities already decoded. */
  append(text: string): void {
    this.pieces.push(text);
  }

  /** Starts a new line; repeated breaks count as one. */
  breakLine(): void {
    if (this.pieces.at(-1) !== LINE_BREAK) {
      this.pieces.push(LINE_BREAK);
    }
  }

  /**
   * Joins the text. Runs of whitespace become one space, and empty lines are dropped.
   * Invisible characters are removed: they split words and can carry a
   * message that people do not see.
   *
   * @param keepSourceLines - Treat line breaks of the source as line breaks, for plain
   * text. In HTML they are ordinary whitespace.
   * @returns The text, one line per block.
   */
  toText(keepSourceLines: boolean): string {
    return this.pieces
      .join('')
      .replaceAll(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, '')
      .split(keepSourceLines ? /[\0\r\n]/u : LINE_BREAK)
      .map((line) => line.replaceAll(/[\s\p{Cc}]+/gu, ' ').trim())
      .filter((line) => line !== '')
      .join('\n');
  }
}
