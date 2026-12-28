import { Injectable } from '@nestjs/common';

/** Cuts text to a length without splitting a UTF-16 surrogate pair. */
@Injectable()
export class TextLimiter {
  /**
   * @param text - Any text.
   * @param maxLength - Longest allowed length in UTF-16 units.
   * @returns The first `maxLength` units, or fewer so that no surrogate pair is split.
   */
  keepFirst(text: string, maxLength: number): string {
    if (text.length <= maxLength) {
      return text;
    }
    return text.slice(0, this.safeEnd(text, maxLength));
  }

  /**
   * @param text - Any text.
   * @param count - Units to remove from the end, at least.
   * @returns The text without its last `count` units, never splitting a surrogate pair.
   */
  dropLast(text: string, count: number): string {
    return this.keepFirst(text, Math.max(0, text.length - count));
  }

  /**
   * Cuts text to at most `maxLength` units at a word boundary. When the cut would fall
   * inside a word, the unfinished word is dropped; a text with no space is cut hard.
   *
   * @param text - Any text, already cleaned of line breaks you want to keep.
   * @param maxLength - Longest allowed length in UTF-16 units.
   * @returns The cut text without trailing whitespace.
   */
  cutAtWordBoundary(text: string, maxLength: number): string {
    const head = this.keepFirst(text, maxLength);
    if (head.length === text.length || /\s/u.test(text.charAt(head.length))) {
      return head.trimEnd();
    }
    const lastSpace = this.lastWhitespaceIndex(head);
    return lastSpace > 0 ? head.slice(0, lastSpace).trimEnd() : head.trimEnd();
  }

  /** End index that keeps a trailing high surrogate together with its low surrogate. */
  private safeEnd(text: string, end: number): number {
    const last = text.charCodeAt(end - 1);
    const isHighSurrogate = last >= 0xd800 && last <= 0xdbff;
    return isHighSurrogate ? end - 1 : end;
  }

  /** Index of the last whitespace character, or -1. Linear: one backward pass. */
  private lastWhitespaceIndex(text: string): number {
    let index = text.length - 1;
    while (index >= 0 && !/\s/u.test(text.charAt(index))) {
      index -= 1;
    }
    return index;
  }
}
