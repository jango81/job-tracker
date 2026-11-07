import type { ThrottlerOptions } from '@nestjs/throttler';

/** Name of the only throttler; routes override its limit with `@Throttle({ default: ... })`. */
export const DEFAULT_THROTTLER_NAME = 'default';

/** One minute, in milliseconds (the throttler works with milliseconds). */
const ONE_MINUTE_MS = 60_000;

/** Limit of every route without its own: 100 requests per minute per client IP. */
export const DEFAULT_THROTTLE: Pick<ThrottlerOptions, 'limit' | 'ttl'> = {
  limit: 100,
  ttl: ONE_MINUTE_MS,
};

/** Login: 5 attempts per minute per client IP, against password guessing. */
export const LOGIN_THROTTLE: Pick<ThrottlerOptions, 'limit' | 'ttl'> = {
  limit: 5,
  ttl: ONE_MINUTE_MS,
};

/** Registration: 5 attempts per minute per client IP, against account spam and enumeration. */
export const REGISTER_THROTTLE: Pick<ThrottlerOptions, 'limit' | 'ttl'> = {
  limit: 5,
  ttl: ONE_MINUTE_MS,
};

/**
 * Logout: 10 per minute per client IP. It is public (it only needs the refresh cookie),
 * so it gets its own limit instead of the default.
 */
export const LOGOUT_THROTTLE: Pick<ThrottlerOptions, 'limit' | 'ttl'> = {
  limit: 10,
  ttl: ONE_MINUTE_MS,
};

/** Token refresh: 10 per minute per client IP; several tabs may refresh at once. */
export const REFRESH_THROTTLE: Pick<ThrottlerOptions, 'limit' | 'ttl'> = {
  limit: 10,
  ttl: ONE_MINUTE_MS,
};
