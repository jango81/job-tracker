import type { FieldConversion } from './field-conversion.interface.js';

/** The company, role and notes of the model's last answer as it was written, before any check. */
export interface RawAnswer {
  /** The model's company, or `null` when it gave none or a value of another type. */
  readonly rawCompany: string | null;

  /** The model's role, or `null` when it gave none or a value of another type. */
  readonly rawRole: string | null;

  /**
   * The non-blank values of the notes, one value per line, in table order. Keys are not part
   * of it, so the code-written labels never reach the language or must-keep checks. `null`
   * when no value is left, so a notes object of only `null` and empty values is no notes.
   */
  readonly rawNotes: string | null;

  /** Notes fields that the model answered in the other kind of value. */
  readonly rawConversions: readonly FieldConversion[];

  /** Notes fields that the model answered with a non-blank value, by field key. */
  readonly rawFilledFields: readonly string[];

  /** Non-blank items of the `other` list, as the model wrote them. */
  readonly rawOther: readonly string[];
}
