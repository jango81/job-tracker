import type { FieldConversion } from './field-conversion.interface.js';

/** The notes of a model answer as the model wrote them, before any production check. */
export interface RawNotes {
  /**
   * The non-blank values of the notes, one value per line, in table order. Keys are not part
   * of it, so the code-written labels never reach the language or must-keep checks. `null`
   * when no value is left, so a notes object of only `null` and empty values is no notes.
   */
  readonly text: string | null;

  /** Fields that the model answered in the other kind of value. */
  readonly conversions: readonly FieldConversion[];

  /** Non-blank items of the `other` list, as the model wrote them. */
  readonly other: readonly string[];
}
