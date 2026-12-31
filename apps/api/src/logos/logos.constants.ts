/** How a stored logo object is uploaded. */
export const LOGO_OBJECT = {
  /** The key is a hash of the content, so an object never changes. */
  CACHE_CONTROL: 'public, max-age=31536000, immutable',
  /** Tries per upload, the first one included. */
  MAX_ATTEMPTS: 2,
} as const;

/** The claim that a user's autofill stored a logo. */
export const LOGO_CLAIM = {
  KEY_PREFIX: 'logo:claim:v1',
  TTL_SECONDS: 24 * 60 * 60,
  /** Longest wait for Redis. */
  WAIT_MS: 2000,
} as const;

/** Format of a logo object key, as the API publishes and validates it. */
export const LOGO_KEY = {
  /** Exact length: a SHA-256 hash in hex. */
  LENGTH: 64,
  /** A SHA-256 hash as lowercase hex, `LENGTH` long. */
  PATTERN: /^[0-9a-f]{64}$/,
  /** Validation message for `PATTERN`. */
  MESSAGE: 'logoKey must be 64 lowercase hexadecimal characters',
} as const;

/** OpenAPI options shared by every nullable `logoKey` property that holds a key. */
export const LOGO_KEY_SCHEMA = {
  type: String,
  pattern: LOGO_KEY.PATTERN.source,
  minLength: LOGO_KEY.LENGTH,
  maxLength: LOGO_KEY.LENGTH,
  nullable: true,
} as const;
