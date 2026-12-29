import { Injectable } from '@nestjs/common';
import { VACANCY_EXTRACTION_LIMITS } from '../vacancy-extraction.constants.js';
import {
  VACANCY_LIST_FACT_KEYS,
  VACANCY_TEXT_FACT_KEYS,
} from '../vacancy-fact-keys.constants.js';
import type { CleanedFacts } from '../interfaces/cleaned-facts.interface.js';
import type { VacancyFacts } from '../interfaces/vacancy-facts.interface.js';
import { TextLimiter } from './text-limiter.js';
import { TextSanitizer } from './text-sanitizer.js';

/** HTML tags. The name starts with a letter; the body stops at the next `<` or `>`, so each scan is short. */
const HTML_TAG = /<\/?[A-Za-z][^<>]{0,500}>/g;

/**
 * A `<` that could open a tag. It is removed after every step that can join text (the markdown
 * link rule can turn `<[img](x)` into `<img`), so no later step can form a tag.
 */
const STRAY_OPEN = /<(?=[A-Za-z!/?])/g;

/**
 * Characters that are invisible or that can split a word, such as a link scheme: zero-width
 * spaces and joiners, the soft hyphen, the Mongolian vowel separator, and the invisible operators
 * U+2060 to U+2064.
 */
const ZERO_WIDTH = /[\u00AD\u180E\u200B-\u200D\u2060-\u2064\uFEFF]/gu;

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
 * an address, `hxxps?:` followed directly by a character, and `data:` before a MIME type
 * (`data:text/html`). Other schemes without `//` (`tel:`, `sms:`, `file:`, `ftp:`) are text, so a
 * phone number such as `Tel:040 123` stays readable.
 *
 * The value runs to the next whitespace or closing bracket, so `(https://a.fi/x)` keeps its `)`.
 * The lookbehind is constant time, so one scan stays linear.
 */
const BARE_LINK =
  /(?<![\p{L}\p{N}+.-])(?:[a-z][a-z0-9+.-]{0,30}:\/\/|www\.|\/\/[a-z0-9-]+\.[a-z0-9.-]+|(?:javascript|vbscript):(?=\S)|mailto:(?=[^\s@]+@\S)|hxxps?:(?=\S)|data:(?=[a-z]+\/[a-z0-9.+-]+))[^\s)\]}>]*/giu;

/**
 * A scheme that ends a value, such as `javascript:`. The value is joined with other values into
 * the notes, where it could start a link, so it is removed. The lookbehind is the same as for
 * the bare links.
 */
const DANGLING_SCHEME =
  /(?<![\p{L}\p{N}+.-])(?:javascript|vbscript|hxxps?):$/iu;

/** A `](` that could close a markdown link once values are joined. A space stops it. */
const LINK_CLOSER = /\]\(/g;

/** A pair of brackets left empty after their link was removed. */
const EMPTY_BRACKETS = /\(\s*\)|\[\s*\]/g;

/** Every bold marker. Each one becomes a space, never nothing, so the text around it cannot join. */
const BOLD_MARKER = /\*\*/g;

/** A bullet at the start of a value: `- `, `* ` or `•`, followed by a space or the end. */
const LEADING_BULLET = /^[-*•](?:\s|$)/u;

/** Whitespace of a one-line value. */
const WHITESPACE_RUN = /\s+/g;

/** Result of cleaning one fact value: the line, or `null`, and whether it was dropped unsettled. */
type SettledValue = {
  readonly text: string | null;
  readonly unsettled: boolean;
};

/** Set to `true` when a fact value of the facts did not settle while the facts were cleaned. */
type CleaningState = { unsettled: boolean };

/**
 * Turns the model's strings into values that may be stored: no markup, links, control, bidi or
 * zero-width characters, and nothing longer than the raw limit. Every raw value is bounded before
 * any regular expression runs. Characters are kept as the page writes them, apart from full-width
 * ASCII, which is folded so that the link and markup rules see the characters it stands for.
 * A fact value becomes one line; it is cut to the notes limits later, by the composer.
 */
@Injectable()
export class DraftCleaner {
  /**
   * @param limiter - Cuts text at a length.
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
   * Cleans every value of the facts, one line each. Each list is read up to its raw item limit,
   * and each value up to its raw length limit; anything beyond is dropped and marked as shortened.
   * A value that does not settle within the pass limit is dropped and marked as shortened too.
   *
   * @param facts - The facts from the answer reader.
   * @returns The cleaned facts and whether raw text was dropped.
   */
  cleanFacts(facts: VacancyFacts): CleanedFacts {
    const state: CleaningState = { unsettled: false };
    const cleaned: VacancyFacts = {
      status: this.cleanText(facts.status, state),
      location: this.cleanText(facts.location, state),
      employment: this.cleanText(facts.employment, state),
      salary: this.cleanText(facts.salary, state),
      published: this.cleanText(facts.published, state),
      deadline: this.cleanText(facts.deadline, state),
      startDate: this.cleanText(facts.startDate, state),
      requirements: this.cleanList(facts.requirements, state),
      tech: this.cleanList(facts.tech, state),
      advantages: this.cleanList(facts.advantages, state),
      tasks: this.cleanList(facts.tasks, state),
      offer: this.cleanList(facts.offer, state),
      other: this.cleanList(facts.other, state),
    };
    return {
      facts: cleaned,
      shortened: state.unsettled || this.dropsRawText(facts),
    };
  }

  /**
   * Cleans one fact value to one line, repeating the rules until nothing changes. The last pass
   * is a check: it changes nothing, so no link, tag or bold marker is left in the result. A value
   * that does not settle within the pass limit is dropped.
   *
   * @param value - One raw fact value.
   * @returns The cleaned line, or `null` when nothing is left.
   */
  cleanFactValue(value: string): string | null {
    return this.settleFactValue(value).text;
  }

  /**
   * The work of `cleanFactValue`, which also tells whether the value was dropped because it did
   * not settle. An empty result is not a drop.
   */
  private settleFactValue(value: string): SettledValue {
    let text = this.limiter.keepFirst(
      value,
      VACANCY_EXTRACTION_LIMITS.maxRawFactLength,
    );
    for (
      let pass = 0;
      pass < VACANCY_EXTRACTION_LIMITS.maxFactCleanPasses;
      pass += 1
    ) {
      const next = this.factPass(text);
      if (next === text) {
        return { text: next === '' ? null : next, unsettled: false };
      }
      text = next;
    }
    return { text: null, unsettled: true };
  }

  /** Cleans a text field; `null` stays `null`, and a value with nothing left becomes `null`. */
  private cleanText(value: string | null, state: CleaningState): string | null {
    if (value === null) {
      return null;
    }
    const settled = this.settleFactValue(value);
    state.unsettled = state.unsettled || settled.unsettled;
    return settled.text;
  }

  /** Cleans the items of a list up to the raw item limit; items with nothing left are dropped. */
  private cleanList(items: readonly string[], state: CleaningState): string[] {
    return items
      .slice(0, VACANCY_EXTRACTION_LIMITS.maxRawFactItems)
      .map((item) => this.cleanText(item, state))
      .filter((item): item is string => item !== null);
  }

  /** `true` when a raw value or the list of raw items is longer than the reader keeps. */
  private dropsRawText(facts: VacancyFacts): boolean {
    const texts: readonly (string | null)[] = VACANCY_TEXT_FACT_KEYS.map(
      (key) => facts[key],
    );
    const lists: readonly (readonly string[])[] = VACANCY_LIST_FACT_KEYS.map(
      (key) => facts[key],
    );
    const rawLimit = VACANCY_EXTRACTION_LIMITS.maxRawFactLength;
    const itemLimit = VACANCY_EXTRACTION_LIMITS.maxRawFactItems;
    return (
      texts.some((text) => text !== null && text.length > rawLimit) ||
      lists.some(
        (list) =>
          list.length > itemLimit ||
          list.some((item) => item.length > rawLimit),
      )
    );
  }

  /**
   * One pass of the rules, in this order: markup and control characters, links, the markup that
   * the link removal may have exposed, bold markers as spaces, the `](` that could close a link,
   * leading bullets, a dangling scheme, one line. Nothing after a link or tag removal can join text
   * into a link or a tag: a removed marker leaves a space, and a bullet is removed only at the start.
   */
  private factPass(text: string): string {
    const withoutLinks = this.stripMarkup(this.stripLinks(this.clean(text)));
    const withoutMarkers = withoutLinks.replace(BOLD_MARKER, ' ');
    const separated = withoutMarkers.replace(LINK_CLOSER, '] (');
    const unbulleted = this.stripLeadingBullets(separated);
    return this.collapse(this.stripDanglingScheme(this.collapse(unbulleted)));
  }

  /** Removes a scheme that ends the value, such as `javascript:`. */
  private stripDanglingScheme(text: string): string {
    return text.replace(DANGLING_SCHEME, '');
  }

  /** Removes every bullet at the start of the value, one at a time. */
  private stripLeadingBullets(text: string): string {
    let result = text.trimStart();
    while (LEADING_BULLET.test(result)) {
      result = result.replace(LEADING_BULLET, '').trimStart();
    }
    return result;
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

  /** Collapses every whitespace run of a one-line value. */
  private collapse(text: string): string {
    return text.replace(WHITESPACE_RUN, ' ').trim();
  }
}
