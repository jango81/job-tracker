import { Injectable } from '@nestjs/common';
import type { ModelAnswer } from '../interfaces/model-answer.interface.js';

/** Reads the model's JSON answer and checks its shape strictly. */
@Injectable()
export class ExtractionAnswerReader {
  /**
   * Accepts an object whose `isVacancy` is a boolean and whose `company`, `role` and `notes`
   * are strings or `null`. Extra keys are ignored; missing keys are invalid.
   *
   * @param content - The parsed JSON object the model wrote.
   * @returns The typed answer, or `null` when any field has another type.
   */
  read(content: unknown): ModelAnswer | null {
    if (!this.isRecord(content)) {
      return null;
    }
    const { isVacancy, company, role, notes } = content;
    if (
      typeof isVacancy !== 'boolean' ||
      !this.isTextOrNull(company) ||
      !this.isTextOrNull(role) ||
      !this.isTextOrNull(notes)
    ) {
      return null;
    }
    return { isVacancy, company, role, notes };
  }

  /** Narrows an unknown value to a plain object; arrays and `null` are excluded. */
  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  /** `true` for a string or `null`. */
  private isTextOrNull(value: unknown): value is string | null {
    return value === null || typeof value === 'string';
  }
}
