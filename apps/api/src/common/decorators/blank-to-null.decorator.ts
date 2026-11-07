import { Transform } from 'class-transformer';

/**
 * Turns an empty or whitespace-only string into `null` before validation, so "no
 * value" has a single representation. Any other string is kept exactly as sent (it is
 * not trimmed), and non-string values are left for the validators to handle.
 */
export const BlankToNull = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() === '' ? null : value,
  );
