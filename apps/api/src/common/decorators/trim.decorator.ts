import { Transform } from 'class-transformer';

/**
 * Trims leading and trailing whitespace of a string before validation, so a value
 * made only of whitespace becomes `''` and fails a minimum length check. Non-string
 * values (including `null`) are left as they are for the validators to handle.
 */
export const Trim = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );
