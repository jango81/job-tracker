import type { FieldConversion } from '../interfaces/field-conversion.interface.js';
import type { RawAnswer } from '../interfaces/raw-answer.interface.js';
import type { RawNotes } from '../interfaces/raw-notes.interface.js';

/** Notes fields that hold one text, in table order. */
const TEXT_FIELDS = [
  'status',
  'location',
  'employment',
  'salary',
  'published',
  'deadline',
  'startDate',
] as const;

/** Notes fields that hold a list of texts, in table order. */
const LIST_FIELDS = [
  'requirements',
  'tech',
  'advantages',
  'tasks',
  'offer',
  'other',
] as const;

/**
 * Reads the model's last answer as the model wrote it, with no production check and no cleaning.
 * The eval scores these raw values: the language check and the must-keep check read them, and a
 * field that came in the other kind of value is recorded as converted.
 */
export class RawAnswerReader {
  /**
   * @param content - The parsed answer of the last call, or `null` when there is none.
   * @returns The company, the role and the raw notes.
   */
  read(content: unknown): RawAnswer {
    const answer = this.isRecord(content) ? content : {};
    return {
      company: this.textOrNull(answer.company),
      role: this.textOrNull(answer.role),
      notes: this.readNotes(answer.notes),
    };
  }

  /** The notes object, or the text of an old-form answer, as raw values with their conversions. */
  private readNotes(notes: unknown): RawNotes {
    if (typeof notes === 'string') {
      return { text: this.textOrNull(notes), conversions: [], other: [] };
    }
    if (!this.isRecord(notes)) {
      return { text: null, conversions: [], other: [] };
    }
    const lines: string[] = [];
    const conversions: FieldConversion[] = [];
    for (const field of TEXT_FIELDS) {
      const values = this.valuesOf(notes[field]);
      if (Array.isArray(notes[field]) && values.length > 0) {
        conversions.push({ field, direction: 'list-as-text' });
      }
      lines.push(...values);
    }
    for (const field of LIST_FIELDS) {
      const value = notes[field];
      if (typeof value === 'string' && value.trim() !== '') {
        conversions.push({ field, direction: 'text-as-list' });
      }
      lines.push(...this.valuesOf(value));
    }
    return {
      text: lines.length === 0 ? null : lines.join('\n'),
      conversions,
      other: this.valuesOf(notes.other),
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
