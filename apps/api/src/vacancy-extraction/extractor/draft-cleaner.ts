import { Injectable } from '@nestjs/common';
import { VACANCY_EXTRACTION_LIMITS } from '../vacancy-extraction.constants.js';
import { TextLimiter } from './text-limiter.js';
import { TextSanitizer } from './text-sanitizer.js';

/** HTML comments. Bounded so that an unclosed `<!--` costs linear time. */
const HTML_COMMENT = /<!--[\s\S]{0,5000}?-->/g;

/** HTML tags. The name must start with a letter; the body is bounded, so the scan stays linear. */
const HTML_TAG = /<\/?[A-Za-z][^<>]{0,500}>/g;

/** Markdown links `[text](target)`: the text stays, the target goes. Both parts are bounded. */
const MARKDOWN_LINK = /\[([^[\]\n]{0,300})\]\([^()\s]{0,2000}\)/g;

/** Bare links: `http(s)://` and `www.` up to the next whitespace. */
const BARE_LINK = /(?:https?:\/\/|www\.)\S*/gi;

/** Runs of spaces and tabs. */
const SPACE_RUN = /[ \t]+/g;

/** Spaces around a line break; spaces are collapsed first, so the match is linear. */
const SPACE_AROUND_BREAK = / ?\n ?/g;

/** Three or more line breaks in a row. */
const BREAK_RUN = /\n{3,}/g;

/**
 * Turns the model's strings into values that may be stored: no HTML, links or control and
 * bidi characters, and never longer than the limit. Long text is never cut for a one-line
 * value; the notes are cut at a word boundary.
 */
@Injectable()
export class DraftCleaner {
  /**
   * @param limiter - Cuts the notes at a word boundary.
   * @param sanitizer - Removes control and bidi characters.
   */
  constructor(
    private readonly limiter: TextLimiter,
    private readonly sanitizer: TextSanitizer,
  ) {}

  /**
   * @param value - The model's company, role or the `JobPosting` value.
   * @param maxLength - Longest allowed length after cleaning.
   * @returns One line without markup, or `null` when it is empty or too long.
   */
  cleanLine(value: string | null, maxLength: number): string | null {
    if (value === null) {
      return null;
    }
    const line = this.stripHtml(this.sanitizer.sanitize(value))
      .replace(/\s+/g, ' ')
      .trim();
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
    const text = this.stripLinks(this.stripHtml(this.sanitizer.sanitize(value)))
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

  /** Replaces comments and tags with a space, so the words around them stay apart. */
  private stripHtml(text: string): string {
    return text.replace(HTML_COMMENT, ' ').replace(HTML_TAG, ' ');
  }

  /** Keeps the text of markdown links and removes bare links. */
  private stripLinks(text: string): string {
    return text.replace(MARKDOWN_LINK, '$1').replace(BARE_LINK, ' ');
  }
}
