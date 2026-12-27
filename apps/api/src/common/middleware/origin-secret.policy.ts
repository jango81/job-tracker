import { createHash, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '@/config/env.validation.js';

/**
 * Decides whether a request carries the origin secret of the trusted proxy.
 *
 * The secret is stored only as its SHA-256 digest, and the header is compared as a
 * digest too: both sides are always 32 bytes, so `timingSafeEqual` never leaks the
 * secret's length or its prefix through timing.
 */
@Injectable()
export class OriginSecretPolicy {
  /** Digest of the configured secret; `undefined` when the check is off. */
  private readonly expectedDigest: Buffer | undefined;

  /**
   * @param config - Validated configuration; reads `ORIGIN_SECRET` once.
   */
  constructor(config: ConfigService<EnvironmentVariables, true>) {
    const secret = config.get('ORIGIN_SECRET', { infer: true });
    this.expectedDigest =
      secret === undefined ? undefined : OriginSecretPolicy.digest(secret);
  }

  /**
   * @returns `true` when `ORIGIN_SECRET` is configured, so requests must prove they came
   * through the proxy and `X-Forwarded-For` may be trusted.
   */
  isEnabled(): boolean {
    return this.expectedDigest !== undefined;
  }

  /**
   * Checks the value of the `X-Origin-Secret` header.
   *
   * @param header - Raw header value. A missing header, a repeated header (Node joins
   * repeated values, or it is an array) and an empty value never match.
   * @returns `true` only when the check is on and the value equals the secret.
   */
  matches(header: string | string[] | undefined): boolean {
    if (this.expectedDigest === undefined || typeof header !== 'string') {
      return false;
    }
    return timingSafeEqual(
      OriginSecretPolicy.digest(header),
      this.expectedDigest,
    );
  }

  /** SHA-256 digest of a value; the same length for every input. */
  private static digest(value: string): Buffer {
    return createHash('sha256').update(value, 'utf8').digest();
  }
}
