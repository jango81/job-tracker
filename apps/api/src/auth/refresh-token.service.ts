import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { REFRESH_TOKEN_BYTES } from './auth.constants.js';

/**
 * Creates refresh tokens and their stored form. A refresh token is not a JWT but
 * 32 random bytes (base64url); only its SHA-256 hash is stored. For a high-entropy
 * token a fast hash is enough, and it allows lookup by a unique index.
 */
@Injectable()
export class RefreshTokenService {
  /**
   * Generates a new refresh token.
   *
   * @returns 32 random bytes as base64url (43 characters, no padding).
   */
  generate(): string {
    return randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
  }

  /**
   * Computes the stored form of a refresh token.
   *
   * @param token - The refresh token as sent by the client.
   * @returns Its SHA-256 digest as 64 lowercase hex characters.
   */
  hash(token: string): string {
    return createHash('sha256').update(token, 'utf8').digest('hex');
  }

  /**
   * Checks a token against a stored hash in constant time.
   *
   * @param token - The refresh token as sent by the client.
   * @param expectedHash - The stored hash.
   * @returns `true` when the token hashes to `expectedHash`; `false` otherwise,
   * including for a hash of a different length.
   */
  matches(token: string, expectedHash: string): boolean {
    const actual = Buffer.from(this.hash(token), 'utf8');
    const expected = Buffer.from(expectedHash, 'utf8');
    // timingSafeEqual throws on different lengths; the length of a hash is not secret.
    if (actual.length !== expected.length) {
      return false;
    }
    return timingSafeEqual(actual, expected);
  }
}
