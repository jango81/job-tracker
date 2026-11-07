import {
  ValidatorConstraint,
  type ValidationArguments,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { Environment } from '@/common/enums/environment.enum.js';

/** URL protocol every non-loopback CORS origin must use in production. */
const HTTPS_PROTOCOL = 'https:';

/** URL protocol allowed in production for loopback origins only. */
const HTTP_PROTOCOL = 'http:';

/**
 * Hosts that may use plain HTTP in production, compared exactly with the parsed
 * `hostname` (so `localhost.evil.com` does not match). They let the production image
 * run locally, for example through docker compose with `http://localhost:5173`.
 */
const LOOPBACK_HOSTNAMES: ReadonlySet<string> = new Set([
  'localhost',
  '127.0.0.1',
]);

/**
 * Requires every CORS origin to use `https://` when `NODE_ENV` is production, so the
 * credentialed cross-origin setup never accepts a web app served over plain HTTP. The
 * only exception is a loopback origin (`localhost` or `127.0.0.1`, any port), which
 * never leaves the machine. Development and test allow `http://` everywhere. The
 * format of each origin is checked separately.
 */
@ValidatorConstraint({ name: 'productionHttpsOrigins' })
export class ProductionHttpsOriginsValidator implements ValidatorConstraintInterface {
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
      origins.every((origin) => this.isAllowedInProduction(origin))
    );
  }

  /** The message names the rule but never the configured values. */
  defaultMessage(): string {
    return 'each value in CORS_ORIGIN must use https:// when NODE_ENV is production (http:// only for localhost or 127.0.0.1)';
  }

  /** Checks one origin by its parsed protocol and hostname, not by string prefix. */
  private isAllowedInProduction(origin: unknown): boolean {
    if (typeof origin !== 'string' || !URL.canParse(origin)) {
      return false;
    }
    const { protocol, hostname } = new URL(origin);
    return (
      protocol === HTTPS_PROTOCOL ||
      (protocol === HTTP_PROTOCOL && LOOPBACK_HOSTNAMES.has(hostname))
    );
  }
}
