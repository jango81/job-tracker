/**
 * The value a schema should check for a native date or time input. Such an input that holds half a
 * value (a day typed, the month not) reports an empty value and `badInput`. A schema cannot see
 * that state, so it gets a value that no date or time accepts, and reports it with its usual
 * malformed-value message.
 */
const MALFORMED_INPUT_VALUE = 'incomplete';

/**
 * Returns `value`, or a malformed value when the input behind `ref` reports `badInput`. The value
 * passed in is not changed; only the value the schema checks is.
 */
export function readNativeInputValue(value: string, ref: unknown): string {
  const badInput = ref instanceof HTMLInputElement && ref.validity.badInput;
  return badInput ? MALFORMED_INPUT_VALUE : value;
}
