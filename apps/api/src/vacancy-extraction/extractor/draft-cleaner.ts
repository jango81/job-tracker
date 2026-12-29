import { Injectable } from '@nestjs/common';
import { VACANCY_EXTRACTION_LIMITS } from '../vacancy-extraction.constants.js';
import { TextLimiter } from './text-limiter.js';
import { TextSanitizer } from './text-sanitizer.js';

/** HTML tags. The name starts with a letter; the body stops at the next `<` or `>`, so each scan is short. */
const HTML_TAG = /<\/?[A-Za-z][^<>]{0,500}>/g;

/**
 * A `<` that could open a tag. It is removed after every step that can join text (the markdown
 * link rule can turn `<[img](x)` into `<img`), so no later step can form a tag.
 */
const STRAY_OPEN = /<(?=[A-Za-z!/?])/g;

/** Zero-width characters, which can split a word such as a link scheme. */
const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF]/gu;

/** Runs of three or more combining marks; a legitimate accent has one or two. */
const MARK_RUN = /\p{M}{3,}/gu;

/** Full-width ASCII forms (U+FF01 to U+FF5E), which stand for the ASCII characters they mirror. */
const FULL_WIDTH_ASCII = /[\uFF01-\uFF5E]/g;

/** Ideographic space, the full-width form of a space. */
const IDEOGRAPHIC_SPACE = /\u3000/g;

/** Markdown links `[text](target)`: the text stays, the target goes. Both parts are bounded. */
const MARKDOWN_LINK = /\[([^[\]\n]{0,300})\]\([^()\s]{0,2000}\)/g;

/**
 * Links without a markdown wrapper. Every form starts at a word boundary: the lookbehind refuses
 * a letter, digit, `+`, `.` or `-` before it, so `Metadata: yes` and `Big data:Spark` stay.
 * `scheme://`, `www.` and `//host` count wherever they start a word. The narrow scheme forms
 * without `//`: `javascript:` and `vbscript:` followed directly by a character, `mailto:` before
 * an address, `hxxp(s):` followed directly by a character, and `data:` before a MIME type
 * (`data:text/html`). Other schemes without `//` (`tel:`, `sms:`, `file:`, `ftp:`) are text, so a
 * phone number such as `Tel:040 123` stays readable.
 *
 * The value runs to the next whitespace, closing bracket or bold marker, so `(https://a.fi/x)`
 * keeps its `)` and `**Site: www.a.fi**` keeps its closing marker. The lookbehind is constant
 * time, so one scan stays linear.
 */
const BARE_LINK =
  /(?<![\p{L}\p{N}+.-])(?:[a-z][a-z0-9+.-]{0,30}:\/\/|www\.|\/\/[a-z0-9-]+\.[a-z0-9.-]+|(?:javascript|vbscript):(?=\S)|mailto:(?=[^\s@]+@\S)|hxxps?:(?=\S)|data:(?=[a-z]+\/[a-z0-9.+-]+))(?:(?!\*\*)[^\s)\]}>])*/giu;

/** Bold marker of a label in notes. */
const BOLD_MARKER = '**';

/** A pair of brackets left empty after their link was removed. */
const EMPTY_BRACKETS = /\(\s*\)|\[\s*\]/g;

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
 * regular expression runs. Characters are kept as the page writes them, apart from full-width
 * ASCII, which is folded so that the link and markup rules see the characters it stands for.
 * A one-line value is never cut; the notes are cut at a word boundary.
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
   * @returns Text with line breaks and without markup or links, at most `maxNotesLength` long.
   * It keeps paired bold labels (`**label**`) and `- ` list markers. `null` when nothing is left.
   */
  cleanNotes(value: string | null): string | null {
    if (value === null) {
      return null;
    }
    const raw = this.limiter.keepFirst(
      value,
      VACANCY_EXTRACTION_LIMITS.maxRawNotesLength,
    );
    const text = this.stripMarkup(this.stripLinks(this.clean(raw)))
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
    const tidied = this.tidyNotes(cut);
    return tidied === '' ? null : tidied;
  }

  /**
   * Sanitizes, drops zero-width characters and long mark runs, folds full-width ASCII and the
   * ideographic space to their ASCII forms, then removes markup. Nothing else is normalised, so
   * `10³`, `1½` and `Acme™` are stored as the page writes them.
   */
  private clean(value: string): string {
    const folded = this.sanitizer
      .sanitize(value)
      .replace(ZERO_WIDTH, '')
      .replace(MARK_RUN, '')
      .replace(FULL_WIDTH_ASCII, (character) =>
        String.fromCharCode(character.charCodeAt(0) - 0xfee0),
      )
      .replace(IDEOGRAPHIC_SPACE, ' ');
    return this.stripMarkup(folded);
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

  /**
   * Keeps the text of markdown links, removes bare links, and drops the brackets that the removal
   * left empty.
   */
  private stripLinks(text: string): string {
    return text
      .replace(MARKDOWN_LINK, '$1')
      .replace(BARE_LINK, ' ')
      .replace(EMPTY_BRACKETS, ' ');
  }

  /**
   * Tidies notes after the cut, line by line: keeps bold labels paired, drops a line that is
   * only `-`, and collapses blank lines.
   *
   * @param text - Notes already cut to their maximum length.
   * @returns The tidied notes, or an empty string.
   */
  private tidyNotes(text: string): string {
    return text
      .split('\n')
      .map((line) => this.tidyLine(line))
      .filter((line) => line !== '-')
      .join('\n')
      .replace(BREAK_RUN, '\n\n')
      .trim();
  }

  /**
   * Splits one line at the bold markers. Parts at odd positions are the insides of pairs; an
   * unpaired last marker becomes a space: with nothing in its place, the text around it could join
   * into a link or a tag after both were removed, as in `//evil**.example`.
   *
   * @param line - One line of notes.
   * @returns The line with every marker paired and no space run.
   */
  private tidyLine(line: string): string {
    const parts = line.split(BOLD_MARKER);
    let result = parts[0];
    let marker = 1;
    while (marker < parts.length) {
      if (marker === parts.length - 1) {
        result += ` ${parts[marker]}`;
        break;
      }
      result += this.boldPair(parts[marker]) + parts[marker + 1];
      marker += 2;
    }
    return result.replace(SPACE_RUN, ' ').trim();
  }

  /**
   * Builds one bold pair from the text between its markers. Spaces at the edges move outside
   * the markers; a pair with nothing inside becomes a space, for the same reason as in `tidyLine`.
   *
   * @param inside - The text between an opening and a closing marker.
   * @returns The pair, or the space that stands in for it.
   */
  private boldPair(inside: string): string {
    const label = inside.trim();
    if (label === '') {
      return ' ';
    }
    const leading = inside.slice(0, inside.length - inside.trimStart().length);
    const trailing = inside.slice(inside.trimEnd().length);
    return `${leading}${BOLD_MARKER}${label}${BOLD_MARKER}${trailing}`;
  }

  /** Collapses every whitespace run of a one-line value. */
  private collapse(text: string): string {
    return text.replace(WHITESPACE_RUN, ' ');
  }
}
