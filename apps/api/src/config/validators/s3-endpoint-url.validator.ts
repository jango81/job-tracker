import {
  ValidatorConstraint,
  type ValidationArguments,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { S3UrlRule } from './s3-url.rule.js';

/**
 * Checks `S3_ENDPOINT`: an absolute https URL, or http for `localhost`, `127.0.0.1` or a host
 * name without a dot (such as the Compose service `seaweedfs`), with no path, credentials, query,
 * fragment or whitespace. The endpoint is the service root; the bucket path belongs to
 * `S3_PUBLIC_URL`. The message never quotes the value.
 */
@ValidatorConstraint({ name: 's3EndpointUrl' })
export class S3EndpointUrlValidator implements ValidatorConstraintInterface {
  /** The S3 URL rule, which composes the shared https-or-loopback rule. */
  private readonly urlRule = new S3UrlRule();

  /** @param value - The normalized `S3_ENDPOINT`. */
  validate(value: unknown): boolean {
    return this.urlRule.isEndpointUrl(value);
  }

  /** The message names the variable and the rule, never the value. */
  defaultMessage(args: ValidationArguments): string {
    return `${args.property} must be an absolute https:// URL (http:// only for localhost, 127.0.0.1 or a host name without a dot) without a path, credentials, query, fragment or whitespace`;
  }
}
