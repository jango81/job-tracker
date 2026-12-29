import { Injectable } from '@nestjs/common';
import type { VacancyPage } from '../interfaces/vacancy-page.interface.js';
import { VACANCY_EXTRACTION_LIMITS } from '../vacancy-extraction.constants.js';
import { TextLimiter } from './text-limiter.js';
import { TextSanitizer } from './text-sanitizer.js';

/**
 * The page in the shape of the JSON the model reads, before the length fit. Strings are
 * sanitized and capped. The keys are written in the order of the object literals.
 */
interface PageInput {
  readonly title: string | null;
  readonly siteName: string | null;
  readonly jobPosting: {
    readonly title: string | null;
    readonly companyName: string | null;
    readonly description: string | null;
  } | null;
  readonly text: string;
}

/** Returned when even the fixed fields do not fit the budget. Valid JSON, carries no page data. */
const EMPTY_OBJECT = '{}';

/**
 * Serializes a page to the JSON the model reads, within a budget measured after JSON escaping.
 *
 * Allocation of the budget that is left after the fixed fields:
 * 1. the `JobPosting` description keeps its first `maxDescriptionLength` characters (guaranteed);
 * 2. the visible text takes what the guaranteed description leaves;
 * 3. the description takes the rest, so a long description keeps its tail when the text is short.
 *
 * Every step is linear in the input, and the builder never throws for a page.
 */
@Injectable()
export class PageInputBuilder {
  /**
   * @param limiter - Cuts text without splitting surrogate pairs.
   * @param sanitizer - Removes control and bidi characters from every value.
   */
  constructor(
    private readonly limiter: TextLimiter,
    private readonly sanitizer: TextSanitizer,
  ) {}

  /**
   * @param page - The untrusted page content.
   * @param maxLength - Largest length of the returned JSON text, in UTF-16 units, after escaping.
   * @returns A JSON object with `title`, `siteName`, `jobPosting` and `text`, at most
   * `maxLength` long. `{}` when the fixed fields alone do not fit.
   */
  build(page: VacancyPage, maxLength: number): string {
    const input = this.capped(page, maxLength);
    const fixedDescription = input.jobPosting?.description === null ? null : '';
    const fixedLength = JSON.stringify(
      this.withValues(input, fixedDescription, ''),
    ).length;
    const available = maxLength - fixedLength;
    if (available < 0) {
      return EMPTY_OBJECT;
    }
    const { description, text } = this.allocate(input, available);
    const json = JSON.stringify(this.withValues(input, description, text));
    return json.length <= maxLength ? json : EMPTY_OBJECT;
  }

  /** Splits the budget left after the fixed fields between the description and the text. */
  private allocate(
    input: PageInput,
    available: number,
  ): { description: string | null; text: string } {
    const description = input.jobPosting?.description ?? null;
    if (description === null) {
      return {
        description: null,
        text: this.fitEscaped(input.text, available),
      };
    }
    const guaranteed = this.limiter.keepFirst(
      description,
      VACANCY_EXTRACTION_LIMITS.maxDescriptionLength,
    );
    const guaranteedLength = this.escapedLength(guaranteed);
    if (guaranteedLength > available) {
      return {
        description: this.fitEscaped(description, available),
        text: '',
      };
    }
    const text = this.fitEscaped(input.text, available - guaranteedLength);
    return {
      description: this.fitEscaped(
        description,
        available - this.escapedLength(text),
      ),
      text,
    };
  }

  /** The page with the given description and text in place of the ones it holds. */
  private withValues(
    input: PageInput,
    description: string | null,
    text: string,
  ): PageInput {
    const posting = input.jobPosting;
    return {
      title: input.title,
      siteName: input.siteName,
      jobPosting: posting === null ? null : { ...posting, description },
      text,
    };
  }

  /** Sanitizes and caps every value. Raw lengths never exceed `maxLength`, which bounds the work. */
  private capped(page: VacancyPage, maxLength: number): PageInput {
    const posting = page.jobPosting;
    return {
      title: this.cap(page.title, VACANCY_EXTRACTION_LIMITS.maxTitleLength),
      siteName: this.cap(
        page.siteName,
        VACANCY_EXTRACTION_LIMITS.maxSiteNameLength,
      ),
      jobPosting:
        posting === null
          ? null
          : {
              title: this.cap(
                posting.title,
                VACANCY_EXTRACTION_LIMITS.maxJobTitleLength,
              ),
              companyName: this.cap(
                posting.companyName,
                VACANCY_EXTRACTION_LIMITS.maxCompanyNameLength,
              ),
              description: this.cap(posting.description, maxLength),
            },
      text: this.limiter.keepFirst(
        this.sanitizer.sanitize(page.text),
        maxLength,
      ),
    };
  }

  /** Sanitizes and caps one value; `null` stays `null`. */
  private cap(value: string | null, maxLength: number): string | null {
    return value === null
      ? null
      : this.limiter.keepFirst(this.sanitizer.sanitize(value), maxLength);
  }

  /**
   * Length of the text between the quotes once JSON-escaped. A valid surrogate pair is written
   * as is, and a lone surrogate is escaped, as `JSON.stringify` does for the whole text.
   */
  private escapedLength(text: string): number {
    return JSON.stringify(text).length - 2;
  }

  /**
   * The longest prefix of `text` whose escaped length is at most `maxEscaped`, cut between code
   * points. A negative limit gives the empty text.
   */
  private fitEscaped(text: string, maxEscaped: number): string {
    let used = 0;
    let end = 0;
    for (const character of text) {
      const size = this.escapedLength(character);
      if (used + size > maxEscaped) {
        break;
      }
      used += size;
      end += character.length;
    }
    return text.slice(0, end);
  }
}
