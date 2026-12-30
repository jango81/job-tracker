import { Injectable } from '@nestjs/common';
import type { VacancyPage } from '../interfaces/vacancy-page.interface.js';
import { VACANCY_EXTRACTION_LIMITS } from '../vacancy-extraction.constants.js';

/** Combining marks. Removed before and after decomposition, so a long run never reaches NFKD. */
const COMBINING_MARK = /\p{M}+/gu;

/** Punctuation, symbols and whitespace: each run becomes one space. Linear. */
const SEPARATOR_RUN = /[\p{P}\p{S}\s]+/gu;

/**
 * Decides whether a value the model gave really comes from the page. A value counts as found
 * when, after normalisation, it appears as whole words in the page title or visible text, so
 * `Oy` is not found inside `Oyster`. The page is normalised once per extraction, and only its
 * first characters are read, the same ones the model saw. Only the parts the model could see are
 * kept, so the check stays linear for hostile pages.
 */
@Injectable()
export class DraftGrounder {
  /**
   * @param page - The untrusted page.
   * @returns The normalised title and the start of the visible text, joined with spaces at both
   * ends and between them, so a whole-word search can match at either end.
   */
  prepare(page: VacancyPage): string {
    const title = this.normalize(
      (page.title ?? '').slice(0, VACANCY_EXTRACTION_LIMITS.maxTitleLength),
    );
    const text = this.normalize(
      page.text.slice(0, VACANCY_EXTRACTION_LIMITS.groundingTextLength),
    );
    return ` ${title} ${text} `;
  }

  /**
   * @param modelValue - The model's company or role, already cleaned, or `null`.
   * @param fallback - The `JobPosting` value, already cleaned, or `null`.
   * @param haystack - The prepared page the value must come from.
   * @returns `modelValue` when it is found on the page, otherwise `fallback` (may be `null`).
   */
  choose(
    modelValue: string | null,
    fallback: string | null,
    haystack: string,
  ): string | null {
    if (modelValue !== null && this.isOnPage(modelValue, haystack)) {
      return modelValue;
    }
    return fallback;
  }

  /** Whole-word search of the normalised value in the prepared page. */
  private isOnPage(value: string, haystack: string): boolean {
    const needle = this.normalize(value);
    if (needle === '') {
      return false;
    }
    return haystack.includes(` ${needle} `);
  }

  /**
   * Removes combining marks, decomposes, removes the marks the decomposition produced, lower-
   * cases and collapses separators. Marks go first so that a long run never reaches NFKD, which
   * is slow on such runs.
   */
  private normalize(value: string): string {
    return value
      .replace(COMBINING_MARK, '')
      .normalize('NFKD')
      .replace(COMBINING_MARK, '')
      .toLowerCase()
      .replace(SEPARATOR_RUN, ' ')
      .trim();
  }
}
