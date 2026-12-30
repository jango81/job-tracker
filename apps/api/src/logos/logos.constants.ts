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
