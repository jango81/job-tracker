import { Transform } from 'class-transformer';
import { EmailNormalizer } from '@/common/utils/email-normalizer.js';

/**
 * class-transformer runs decorators outside Nest's DI container, so the decorator
 * holds its own instance of the stateless normalizer.
 */
const emailNormalizer = new EmailNormalizer();

/**
 * Normalizes an email before validation (see `EmailNormalizer`). Non-string values
 * are left as they are for the validators to reject.
 */
export const NormalizeEmail = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? emailNormalizer.normalize(value) : value,
  );
