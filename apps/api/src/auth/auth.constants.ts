import type { PasswordHashingOptions } from './interfaces/password-hashing-options.interface.js';

/** Injection token of the `PasswordHashingOptions` used by `PasswordHasher`. */
export const PASSWORD_HASHING_OPTIONS = Symbol('PASSWORD_HASHING_OPTIONS');

/**
 * argon2id cost used in production: the OWASP Password Storage Cheat Sheet minimum
 * (19 MiB memory, 2 iterations, parallelism 1). Real hashes and the dummy hash used
 * for unknown emails share these values, so both take the same time to verify.
 */
export const ARGON2_OPTIONS: PasswordHashingOptions = {
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

/** Signing algorithm of access tokens; verification accepts this one only. */
export const ACCESS_TOKEN_ALGORITHM = 'HS256';

/** Random bytes in a refresh token (256 bits of entropy). */
export const REFRESH_TOKEN_BYTES = 32;

/** Name of the Passport strategy that validates access tokens. */
export const JWT_STRATEGY = 'jwt';

/** Longest stored `User-Agent` value; longer headers are truncated (`sessions.user_agent`). */
export const USER_AGENT_MAX_LENGTH = 512;
