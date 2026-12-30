import {
  ValidatorConstraint,
  type ValidationArguments,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { HttpsOrLoopbackUrlRule } from './https-or-loopback-url.rule.js';

/** A query or fragment marker anywhere in the value, including a bare `?` or `#`. */
const QUERY_OR_FRAGMENT_PATTERN = /[?#]/;

/**
 * Any whitespace, including line breaks. The URL parser silently strips or encodes some of it,
 * so it must be rejected on the raw value, after the outer blanks were trimmed.
 */
const WHITESPACE_PATTERN = /\s/;

/**
 * Checks the base URL of an outbound service (`LLM_BASE_URL`, `S3_ENDPOINT`): an absolute https
 * URL (or http for loopback, in every environment), with no credentials, query, fragment or
 * whitespace. A path is allowed, for example `https://host/v1`. Credentials are rejected because
 * the URL may hold secrets, and the message never quotes it.
 */
@ValidatorConstraint({ name: 'baseUrl' })
export class BaseUrlValidator implements ValidatorConstraintInterface {
  /** The https-or-loopback rule, shared with the CORS origin validator. */
  private readonly urlRule = new HttpsOrLoopbackUrlRule();

  /**
   * @param value - The normalized URL.
   * @returns `true` when the value is an allowed URL without credentials, query, fragment or
   * whitespace.
   */
  validate(value: unknown): boolean {
    return (
      typeof value === 'string' &&
      !WHITESPACE_PATTERN.test(value) &&
      this.urlRule.isAllowed(value) &&
      !QUERY_OR_FRAGMENT_PATTERN.test(value) &&
      this.hasNoCredentials(value)
    );
  }

  /** The message names the variable and the rule, never the value. */
  defaultMessage(args: ValidationArguments): string {
    return `${args.property} must be an absolute https:// URL (http:// only for localhost or 127.0.0.1) without credentials, query, fragment or whitespace`;
  }

  /** Only called after `urlRule` accepted the value, so the URL always parses. */
  private hasNoCredentials(value: string): boolean {
    const { username, password } = new URL(value);
    return username === '' && password === '';
  }
}
