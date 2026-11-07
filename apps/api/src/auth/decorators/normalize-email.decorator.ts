import { Transform } from 'class-transformer';

/**
 * Trims and lowercases an email before validation, so `A@X.io` and ` a@x.io ` are the
 * same account. Non-string values are left as they are for the validators to reject.
 */
export const NormalizeEmail = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  );
