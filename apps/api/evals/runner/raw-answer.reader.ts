import type { FieldConversion } from '../interfaces/field-conversion.interface.js';
import type { RawAnswer } from '../interfaces/raw-answer.interface.js';
import {
  VACANCY_LIST_FACT_KEYS,
  VACANCY_TEXT_FACT_KEYS,
} from '@/vacancy-extraction/vacancy-fact-keys.constants.js';

/** The fields of a raw answer that come from the notes. */
type RawNotesValues = Pick<
  RawAnswer,
  'rawNotes' | 'rawConversions' | 'rawFilledFields' | 'rawOther'
>;

/**
 * Reads the model's last answer as the model wrote it, with no production check and no cleaning.
 * The eval scores these raw values: the language check reads them. Must-keep facts are checked in
 * the final notes; the raw values only explain where one was lost. A field that came in the other
 * kind of value is recorded as converted.
 */
export class RawAnswerReader {
  /**
   * @param content - The parsed answer of the last call, or `null` when there is none.
   * @returns The raw company, role and notes, with the conversions, the filled fields and the other list.
   */
  read(content: unknown): RawAnswer {
    const answer = this.isRecord(content) ? content : {};
    return {
      rawCompany: this.textOrNull(answer.company),
      rawRole: this.textOrNull(answer.role),
      ...this.readNotes(answer.notes),
    };
  }

  /**
   * The notes object, or the text of an old-form answer, as raw values with their conversions and
   * the keys of the fields that hold a non-blank value, in table order. Other values give no notes.
   */
  private readNotes(notes: unknown): RawNotesValues {
    if (typeof notes === 'string') {
      return {
        rawNotes: this.textOrNull(notes),
        rawConversions: [],
        rawFilledFields: [],
        rawOther: [],
      };
    }
    if (!this.isRecord(notes)) {
      return {
        rawNotes: null,
        rawConversions: [],
        rawFilledFields: [],
        rawOther: [],
      };
    }
    const lines: string[] = [];
    const conversions: FieldConversion[] = [];
    const filled: string[] = [];
    for (const field of VACANCY_TEXT_FACT_KEYS) {
      const values = this.valuesOf(notes[field]);
      if (Array.isArray(notes[field]) && values.length > 0) {
        conversions.push({ field, direction: 'list-as-text' });
      }
      if (values.length > 0) {
        filled.push(field);
      }
      lines.push(...values);
    }
    for (const field of VACANCY_LIST_FACT_KEYS) {
      const value = notes[field];
      if (typeof value === 'string' && value.trim() !== '') {
        conversions.push({ field, direction: 'text-as-list' });
      }
      const values = this.valuesOf(value);
      if (values.length > 0) {
        filled.push(field);
      }
      lines.push(...values);
    }
    return {
      rawNotes: lines.length === 0 ? null : lines.join('\n'),
      rawConversions: conversions,
      rawFilledFields: filled,
      rawOther: this.valuesOf(notes.other),
    };
  }

  /** The non-blank text values of a field: one text, or the texts of a list. */
  private valuesOf(value: unknown): string[] {
    if (typeof value === 'string') {
      return this.nonBlank([value]);
    }
    return Array.isArray(value) ? this.nonBlank(value) : [];
  }

  /** The trimmed strings that are not blank, in order; other items are skipped. */
  private nonBlank(items: readonly unknown[]): string[] {
    return items
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter((item) => item !== '');
  }

  /** The trimmed text, or `null` for a value that is not text or is blank. */
  private textOrNull(value: unknown): string | null {
    return typeof value === 'string' && value.trim() !== ''
      ? value.trim()
      : null;
  }

  /** Narrows an unknown value to a plain object; arrays and `null` are excluded. */
  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
}
