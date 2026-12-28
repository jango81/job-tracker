import { Injectable } from '@nestjs/common';
import type { VacancyPage } from '../interfaces/vacancy-page.interface.js';

/** Combining marks, removed after decomposition so that `Ō` matches `O`. */
const COMBINING_MARK = /\p{M}+/gu;

/** Punctuation, symbols and whitespace: each run becomes one space. Linear. */
const SEPARATOR_RUN = /[\p{P}\p{S}\s]+/gu;

/**
 * Decides whether a value the model gave really comes from the page. A value counts as found
 * when, after normalisation, it appears as whole words in the page title or visible text, so
 * `Oy` is not found inside `Oyster`.
 */
@Injectable()
export class DraftGrounder {
  /**
   * @param modelValue - The model's company or role, already cleaned, or `null`.
   * @param fallback - The `JobPosting` value, already cleaned, or `null`.
   * @param page - The page the value must come from.
   * @returns `modelValue` when it is found on the page, otherwise `fallback` (may be `null`).
   */
  choose(
    modelValue: string | null,
    fallback: string | null,
    page: VacancyPage,
  ): string | null {
    if (modelValue !== null && this.isOnPage(modelValue, page)) {
      return modelValue;
    }
    return fallback;
  }

  /** Whole-word, normalised search in the title and the visible text. */
  private isOnPage(value: string, page: VacancyPage): boolean {
    const needle = this.normalize(value);
    if (needle === '') {
      return false;
    }
    const haystack = ` ${this.normalize(page.title ?? '')} ${this.normalize(page.text)} `;
    return haystack.includes(` ${needle} `);
  }

  /** NFKD, marks removed, lower case, separators collapsed to single spaces, trimmed. */
  private normalize(value: string): string {
    return value
      .normalize('NFKD')
      .replace(COMBINING_MARK, '')
      .toLowerCase()
      .replace(SEPARATOR_RUN, ' ')
      .trim();
  }
}
