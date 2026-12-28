import { Injectable } from '@nestjs/common';
import type { VacancyPage } from '../interfaces/vacancy-page.interface.js';
import { VACANCY_EXTRACTION_LIMITS } from '../vacancy-extraction.constants.js';
import { TextLimiter } from './text-limiter.js';
import { TextSanitizer } from './text-sanitizer.js';

/** The page as the model reads it, before the length fit. Strings are sanitized and capped. */
interface PageParts {
  readonly title: string | null;
  readonly siteName: string | null;
  readonly hasPosting: boolean;
  readonly jobTitle: string | null;
  readonly companyName: string | null;
  readonly description: string | null;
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
    const parts = this.cappedParts(page, maxLength);
    const fixedLength = this.serialize({
      ...parts,
      description: parts.hasPosting ? '' : null,
      text: '',
    }).length;
    const available = maxLength - fixedLength;
    if (available < 0) {
      return EMPTY_OBJECT;
    }
    const { description, text } = this.allocate(parts, available);
    const json = this.serialize({ ...parts, description, text });
    return json.length <= maxLength ? json : EMPTY_OBJECT;
  }

  /** Splits the budget left after the fixed fields between the description and the text. */
  private allocate(
    parts: PageParts,
    available: number,
  ): { description: string | null; text: string } {
    const description = parts.hasPosting ? parts.description : null;
    if (description === null) {
      return {
        description: null,
        text: this.fitEscaped(parts.text, available),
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
    const text = this.fitEscaped(parts.text, available - guaranteedLength);
    return {
      description: this.fitEscaped(
        description,
        available - this.escapedLength(text),
      ),
      text,
    };
  }

  /** Sanitizes and caps every value. Raw lengths never exceed `maxLength`, which bounds the work. */
  private cappedParts(page: VacancyPage, maxLength: number): PageParts {
    const posting = page.jobPosting;
    return {
      title: this.cap(page.title, VACANCY_EXTRACTION_LIMITS.maxTitleLength),
      siteName: this.cap(
        page.siteName,
        VACANCY_EXTRACTION_LIMITS.maxSiteNameLength,
      ),
      hasPosting: posting !== null,
      jobTitle: this.cap(
        posting?.title ?? null,
        VACANCY_EXTRACTION_LIMITS.maxJobTitleLength,
      ),
      companyName: this.cap(
        posting?.companyName ?? null,
        VACANCY_EXTRACTION_LIMITS.maxCompanyNameLength,
      ),
      description: this.cap(posting?.description ?? null, maxLength),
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

  /** Builds the JSON text for the given parts. */
  private serialize(parts: PageParts): string {
    return JSON.stringify({
      title: parts.title,
      siteName: parts.siteName,
      jobPosting: parts.hasPosting
        ? {
            title: parts.jobTitle,
            companyName: parts.companyName,
            description: parts.description,
          }
        : null,
      text: parts.text,
    });
  }

  /**
   * Length of the text between the quotes once JSON-escaped. Measured per code point, so a
   * surrogate pair counts as written and a lone surrogate as its escape.
   */
  private escapedLength(text: string): number {
    let total = 0;
    for (const character of text) {
      total += JSON.stringify(character).length - 2;
    }
    return total;
  }

  /**
   * The longest prefix of `text` whose escaped length is at most `maxEscaped`, cut between code
   * points. A negative limit gives the empty text.
   */
  private fitEscaped(text: string, maxEscaped: number): string {
    let used = 0;
    let end = 0;
    for (const character of text) {
      const size = JSON.stringify(character).length - 2;
      if (used + size > maxEscaped) {
        break;
      }
      used += size;
      end += character.length;
    }
    return text.slice(0, end);
  }
}
