import { Injectable } from '@nestjs/common';
import type { JobPosting } from '../interfaces/job-posting.interface.js';
import type { VacancyPage } from '../interfaces/vacancy-page.interface.js';
import { VACANCY_EXTRACTION_LIMITS } from '../vacancy-extraction.constants.js';
import { TextLimiter } from './text-limiter.js';
import { TextSanitizer } from './text-sanitizer.js';

/** The page data as the model receives it. Every field is already capped and sanitized. */
interface PageInputFields {
  readonly title: string | null;
  readonly siteName: string | null;
  readonly jobPosting: JobPosting | null;
}

/**
 * Serializes a page to the JSON the model reads. Each field is capped first, so the fixed
 * part is bounded; the visible text takes the rest of the budget.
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
   * @param maxLength - Largest length of the returned JSON text, in UTF-16 units.
   * @returns A JSON object with `title`, `siteName`, `jobPosting` and `text`, at most
   * `maxLength` long.
   * @throws Error when the capped fields alone do not fit, which the field caps rule out.
   */
  build(page: VacancyPage, maxLength: number): string {
    const fields = this.cappedFields(page);
    let text = this.limiter.keepFirst(
      this.sanitizer.sanitize(page.text),
      maxLength,
    );
    let json = this.serialize(fields, text);
    while (json.length > maxLength) {
      if (text.length === 0) {
        throw new Error('page fields exceed the model input budget');
      }
      // Each removed text unit shrinks the JSON by at least one unit, so this converges.
      text = this.limiter.dropLast(text, json.length - maxLength);
      json = this.serialize(fields, text);
    }
    return json;
  }

  /** Caps every field of the page, except the visible text. */
  private cappedFields(page: VacancyPage): PageInputFields {
    const { jobPosting } = page;
    return {
      title: this.cap(page.title, VACANCY_EXTRACTION_LIMITS.maxTitleLength),
      siteName: this.cap(
        page.siteName,
        VACANCY_EXTRACTION_LIMITS.maxSiteNameLength,
      ),
      jobPosting:
        jobPosting === null
          ? null
          : {
              title: this.cap(
                jobPosting.title,
                VACANCY_EXTRACTION_LIMITS.maxJobTitleLength,
              ),
              companyName: this.cap(
                jobPosting.companyName,
                VACANCY_EXTRACTION_LIMITS.maxCompanyNameLength,
              ),
              description: this.cap(
                jobPosting.description,
                VACANCY_EXTRACTION_LIMITS.maxDescriptionLength,
              ),
            },
    };
  }

  /** Sanitizes and caps one value; `null` stays `null`. */
  private cap(value: string | null, maxLength: number): string | null {
    return value === null
      ? null
      : this.limiter.keepFirst(this.sanitizer.sanitize(value), maxLength);
  }

  /** Builds the JSON text for the given fields and visible text. */
  private serialize(fields: PageInputFields, text: string): string {
    return JSON.stringify({
      title: fields.title,
      siteName: fields.siteName,
      jobPosting: fields.jobPosting,
      text,
    });
  }
}
