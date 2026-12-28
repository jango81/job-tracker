import { Injectable } from '@nestjs/common';
import { VACANCY_EXTRACTION_LIMITS } from '../vacancy-extraction.constants.js';
import { TextLimiter } from './text-limiter.js';
import { TextSanitizer } from './text-sanitizer.js';

/** HTML tags. The name starts with a letter; the body stops at the next `<` or `>`, so each scan is short. */
const HTML_TAG = /<\/?[A-Za-z][^<>]{0,500}>/g;

/** A `<` that could open a tag. Once tags are gone, nothing else can form one. */
const STRAY_OPEN = /<(?=[A-Za-z!/?])/g;

/** Zero-width characters, which can split a word such as a link scheme. */
const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF]/gu;

/** Runs of three or more combining marks; a legitimate accent has one or two. */
const MARK_RUN = /\p{M}{3,}/gu;

/** Markdown links `[text](target)`: the text stays, the target goes. Both parts are bounded. */
const MARKDOWN_LINK = /\[([^[\]\n]{0,300})\]\([^()\s]{0,2000}\)/g;

/**
 * Links without a markdown wrapper. Every form must start at a word boundary: the lookbehind
 * refuses a letter, digit, `+`, `.` or `-` before it, so `Metadata: yes` and `Big data: Spark` are
 * kept. `scheme://`, `www.` and `//host` count anywhere they start a word. A scheme without `//`
 * (`javascript:`, `data:`, `mailto:`, `hxxps:` and similar) counts only when a non-space
 * character follows the colon directly, so `Tel: 040 123` stays. The value runs to the next
 * whitespace, and the lookbehind is constant time, so one scan stays linear.
 */
const BARE_LINK =
  /(?<![\p{L}\p{N}+.-])(?:[a-z][a-z0-9+.-]{0,30}:\/\/|www\.|\/\/[a-z0-9-]+\.[a-z0-9.-]+|(?:javascript|vbscript|data|mailto|ftp|file|tel|sms|hxxps?):(?=\S))\S*/giu;

/** Runs of spaces and tabs. */
const SPACE_RUN = /[ \t]+/g;

/** Spaces around a line break; spaces are collapsed first, so the match is linear. */
const SPACE_AROUND_BREAK = / ?\n ?/g;

/** Three or more line breaks in a row. */
const BREAK_RUN = /\n{3,}/g;

/** Whitespace of a one-line value. */
const WHITESPACE_RUN = /\s+/g;

/**
 * Turns the model's strings into values that may be stored: no markup, links, control, bidi or
 * zero-width characters, and never longer than the limit. Every raw value is bounded before any
 * regular expression runs. A one-line value is never cut; the notes are cut at a word boundary.
 */
@Injectable()
export class DraftCleaner {
  /**
   * @param limiter - Cuts text at a length or a word boundary.
   * @param sanitizer - Removes control and bidi characters.
   */
  constructor(
    private readonly limiter: TextLimiter,
    private readonly sanitizer: TextSanitizer,
  ) {}

  /**
   * @param value - The model's company, role or the `JobPosting` value.
   * @param maxLength - Longest allowed length after cleaning.
   * @returns One line without markup, or `null` when it is empty or too long. A raw value far
   * above the limit is `null` without being scanned.
   */
  cleanLine(value: string | null, maxLength: number): string | null {
    if (
      value === null ||
      value.length > maxLength * VACANCY_EXTRACTION_LIMITS.rawLineLengthFactor
    ) {
      return null;
    }
    const line = this.collapse(this.clean(value)).trim();
    return line === '' || line.length > maxLength ? null : line;
  }

  /**
   * @param value - The model's notes.
   * @returns Plain text without markup or links, at most `maxNotesLength` long, or `null`
   * when nothing is left.
   */
  cleanNotes(value: string | null): string | null {
    if (value === null) {
      return null;
    }
    const raw = this.limiter.keepFirst(
      value,
      VACANCY_EXTRACTION_LIMITS.maxRawNotesLength,
    );
    const text = this.stripLinks(this.clean(raw))
      .replace(SPACE_RUN, ' ')
      .replace(SPACE_AROUND_BREAK, '\n')
      .replace(BREAK_RUN, '\n\n')
      .trim();
    if (text === '') {
      return null;
    }
    const cut = this.limiter.cutAtWordBoundary(
      text,
      VACANCY_EXTRACTION_LIMITS.maxNotesLength,
    );
    return cut === '' ? null : cut;
  }

  /**
   * Sanitizes, drops zero-width characters and long mark runs, then applies compatibility
   * normalisation, so full-width forms such as `ｈｔｔｐｓ：／／` become the ASCII they stand for
   * before the link and markup rules look at them. Then markup is removed.
   */
  private clean(value: string): string {
    const normalized = this.sanitizer
      .sanitize(value)
      .replace(ZERO_WIDTH, '')
      .replace(MARK_RUN, '')
      .normalize('NFKC');
    return this.stripMarkup(normalized);
  }

  /**
   * Removes comments, then tags in repeated passes (a removed tag can expose another, as in
   * `<img<b>`), then the `<` that could still open a tag. Each pass is linear and the passes are
   * bounded.
   */
  private stripMarkup(text: string): string {
    let stable = this.stripComments(text);
    for (
      let pass = 0;
      pass < VACANCY_EXTRACTION_LIMITS.maxMarkupPasses;
      pass += 1
    ) {
      const next = stable.replace(HTML_TAG, ' ');
      if (next === stable) {
        break;
      }
      stable = next;
    }
    return stable.replace(STRAY_OPEN, ' ');
  }

  /**
   * Removes `<!-- ... -->` comments in one forward scan. An opening marker without a closing
   * marker is left as text, which stops the scan, so the cost stays linear.
   */
  private stripComments(text: string): string {
    let result = '';
    let position = 0;
    for (;;) {
      const open = text.indexOf('<!--', position);
      if (open === -1) {
        break;
      }
      const close = text.indexOf('-->', open + 4);
      if (close === -1) {
        break;
      }
      result += `${text.slice(position, open)} `;
      position = close + 3;
    }
    return result + text.slice(position);
  }

  /** Keeps the text of markdown links and removes bare links. */
  private stripLinks(text: string): string {
    return text.replace(MARKDOWN_LINK, '$1').replace(BARE_LINK, ' ');
  }

  /** Collapses every whitespace run of a one-line value. */
  private collapse(text: string): string {
    return text.replace(WHITESPACE_RUN, ' ');
  }
}
