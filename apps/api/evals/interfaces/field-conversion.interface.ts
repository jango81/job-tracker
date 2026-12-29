/**
 * A notes field that the model answered in the other kind of value: a text for a list field, or
 * a list for a text field. The production reader accepts both, so the answer is not retried.
 */
export interface FieldConversion {
  /** Notes key, for example `tech` or `location`. */
  readonly field: string;

  /** `text-as-list`: a text in a list field. `list-as-text`: a list in a text field. */
  readonly direction: 'text-as-list' | 'list-as-text';
}
