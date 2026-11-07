/**
 * A fixed limit: `limit` requests per `ttl` milliseconds. Plain numbers (the throttler
 * also accepts functions), so tests can read the limit.
 */
export interface ThrottleLimit {
  limit: number;
  ttl: number;
}
