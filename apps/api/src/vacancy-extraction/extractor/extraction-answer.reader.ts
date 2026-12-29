import { Injectable } from '@nestjs/common';
import type { ModelAnswer } from '../interfaces/model-answer.interface.js';
import type { VacancyFacts } from '../interfaces/vacancy-facts.interface.js';

/** Notes keys that hold one text. */
const TEXT_FACT_KEYS = [
  'status',
  'location',
  'employment',
  'salary',
  'published',
  'deadline',
  'startDate',
] as const;

/** Notes keys that hold a list of texts. */
const LIST_FACT_KEYS = [
  'requirements',
  'tech',
  'advantages',
  'tasks',
  'offer',
  'other',
] as const;

/** Joins the texts of a list that was given for a text field. */
const TEXT_JOINER = '; ';

/**
 * Reads the model's JSON answer and checks its shape. A small slip is accepted and read into the
 * usual form: a missing field, `null` or blank text is no fact, one text for a list field is a
 * list of one, and a list of texts for a text field is joined. Any other type, and the old
 * text form of `notes`, makes the answer invalid, so it is retried once.
 */
@Injectable()
export class ExtractionAnswerReader {
  /**
   * @param content - The parsed JSON object the model wrote.
   * @returns The typed answer, or `null` when the answer is invalid. Extra keys are ignored;
   * a missing `isVacancy`, `company`, `role` or `notes` key is invalid.
   */
  read(content: unknown): ModelAnswer | null {
    if (!this.isRecord(content)) {
      return null;
    }
    const { isVacancy, company, role, notes } = content;
    if (
      typeof isVacancy !== 'boolean' ||
      !this.isTextOrNull(company) ||
      !this.isTextOrNull(role)
    ) {
      return null;
    }
    if (notes === null) {
      return { isVacancy, company, role, notes: null };
    }
    const facts = this.readFacts(notes);
    return facts === null ? null : { isVacancy, company, role, notes: facts };
  }

  /**
   * @param notes - The `notes` value of the answer, which must be an object.
   * @returns The facts, or `null` when the value has another shape or a value of another type.
   */
  private readFacts(notes: unknown): VacancyFacts | null {
    if (!this.isRecord(notes)) {
      return null;
    }
    const textKeysValid = TEXT_FACT_KEYS.every((key) =>
      this.isFactValue(notes[key]),
    );
    const listKeysValid = LIST_FACT_KEYS.every((key) =>
      this.isFactValue(notes[key]),
    );
    if (!textKeysValid || !listKeysValid) {
      return null;
    }
    return {
      status: this.readText(notes.status),
      location: this.readText(notes.location),
      employment: this.readText(notes.employment),
      salary: this.readText(notes.salary),
      published: this.readText(notes.published),
      deadline: this.readText(notes.deadline),
      startDate: this.readText(notes.startDate),
      requirements: this.readList(notes.requirements),
      tech: this.readList(notes.tech),
      advantages: this.readList(notes.advantages),
      tasks: this.readList(notes.tasks),
      offer: this.readList(notes.offer),
      other: this.readList(notes.other),
    };
  }

  /**
   * A text, `null`, a missing value, or a list whose items are texts or `null`. Any other
   * value, such as a number or a nested list, is not accepted.
   */
  private isFactValue(value: unknown): boolean {
    if (value === undefined || value === null || typeof value === 'string') {
      return true;
    }
    return (
      Array.isArray(value) &&
      value.every((item) => item === null || typeof item === 'string')
    );
  }

  /** The text of a text field: blank is no fact, a list is joined with `; `. */
  private readText(value: unknown): string | null {
    if (typeof value === 'string') {
      return value.trim() === '' ? null : value;
    }
    if (Array.isArray(value)) {
      const texts = this.nonBlankTexts(value);
      return texts.length === 0 ? null : texts.join(TEXT_JOINER);
    }
    return null;
  }

  /** The items of a list field: one text is a list of one, blank is an empty list. */
  private readList(value: unknown): string[] {
    if (typeof value === 'string') {
      return this.nonBlankTexts([value]);
    }
    return Array.isArray(value) ? this.nonBlankTexts(value) : [];
  }

  /** The strings of a list that are not blank, in order. */
  private nonBlankTexts(items: readonly unknown[]): string[] {
    return items.filter(
      (item): item is string => typeof item === 'string' && item.trim() !== '',
    );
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
