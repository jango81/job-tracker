import {
  ValidatorConstraint,
  type ValidationArguments,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { S3UrlRule } from './s3-url.rule.js';

/**
 * Checks `S3_PUBLIC_URL`: an absolute https URL, or http for `localhost` and `127.0.0.1`,
 * with no credentials, query, fragment or whitespace. The path is kept, because it names the
 * bucket. The message never quotes the value.
 */
@ValidatorConstraint({ name: 's3PublicUrl' })
export class S3PublicUrlValidator implements ValidatorConstraintInterface {
  /** The S3 URL rule, which composes the shared https-or-loopback rule. */
  private readonly urlRule = new S3UrlRule();

  /** @param value - The normalized `S3_PUBLIC_URL`. */
  validate(value: unknown): boolean {
    return this.urlRule.isPublicUrl(value);
  }

  /** The message names the variable and the rule, never the value. */
  defaultMessage(args: ValidationArguments): string {
    return `${args.property} must be an absolute https:// URL (http:// only for localhost or 127.0.0.1) without credentials, query, fragment or whitespace`;
  }
}
