import {
  ValidatorConstraint,
  type ValidationArguments,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { Environment } from '@/common/enums/environment.enum.js';
import { HttpsOrLoopbackUrlRule } from './https-or-loopback-url.rule.js';

/**
 * Requires every CORS origin to use `https://` when `NODE_ENV` is production, so the
 * credentialed cross-origin setup never accepts a web app served over plain HTTP. The
 * only exception is a loopback origin (`localhost` or `127.0.0.1`, any port), which
 * never leaves the machine. Development and test allow `http://` everywhere. The
 * format of each origin is checked separately.
 */
@ValidatorConstraint({ name: 'productionHttpsOrigins' })
export class ProductionHttpsOriginsValidator implements ValidatorConstraintInterface {
  /** The https-or-loopback rule, shared with the LLM base URL validator. */
  private readonly urlRule = new HttpsOrLoopbackUrlRule();

  /**
   * @param origins - The parsed `CORS_ORIGIN` list.
   * @param args - Validation context; `args.object` holds the other variables.
   * @returns `true` outside production, or when every origin is `https://` or an
   * `http://` loopback origin.
   */
  validate(origins: unknown, args: ValidationArguments): boolean {
    if (Reflect.get(args.object, 'NODE_ENV') !== Environment.PRODUCTION) {
      return true;
    }
    return (
      Array.isArray(origins) &&
      origins.every((origin) => this.urlRule.isAllowed(origin))
    );
  }

  /** The message names the rule but never the configured values. */
  defaultMessage(): string {
    return 'each value in CORS_ORIGIN must use https:// when NODE_ENV is production (http:// only for localhost or 127.0.0.1)';
  }
}
