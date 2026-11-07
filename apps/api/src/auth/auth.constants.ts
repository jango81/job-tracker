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

/** `iss` claim of access tokens; verification rejects any other issuer. */
export const ACCESS_TOKEN_ISSUER = 'job-tracker-api';

/**
 * `aud` claim of access tokens; verification rejects any other audience, so a token
 * minted for another purpose with the same secret is not accepted as an access token.
 */
export const ACCESS_TOKEN_AUDIENCE = 'job-tracker-api:access';

/** Milliseconds per second; session and cookie lifetimes are configured in seconds. */
export const MS_PER_SECOND = 1000;

/** Random bytes in a refresh token (256 bits of entropy). */
export const REFRESH_TOKEN_BYTES = 32;

/** Name of the Passport strategy that validates access tokens. */
export const JWT_STRATEGY = 'jwt';

/** Longest stored `User-Agent` value; longer headers are truncated (`sessions.user_agent`). */
export const USER_AGENT_MAX_LENGTH = 512;

/** Route of the auth endpoints: `/api/v1/auth/...`. */
export const AUTH_ROUTE = 'auth';

/** The only token type the API issues; clients send it as `Authorization: Bearer`. */
export const ACCESS_TOKEN_TYPE = 'Bearer';

/** Longest accepted email (RFC 5321 path limit); matches `users.email varchar(254)`. */
export const EMAIL_MAX_LENGTH = 254;

/** Shortest accepted password on registration. */
export const PASSWORD_MIN_LENGTH = 8;

/** Longest accepted password; bounds the argon2 input and request cost. */
export const PASSWORD_MAX_LENGTH = 128;
