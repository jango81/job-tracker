/** The liveness probe, relative to the API base (`/api/v1`). */
export const HEALTH_LIVE_PATH = '/health/live';

/** The longest a wait for the API may last, in total, including the polls in flight. */
export const WAIT_LIMIT_MS = 90_000;

/**
 * How long one poll may take before it is started again. Kept under the client's 15 s request
 * timeout, so only this timer ends a poll, never the client's timeout.
 */
export const POLL_REQUEST_TIMEOUT_MS = 10_000;

/** The pause between two polls that did not get a live answer. */
export const POLL_RETRY_DELAY_MS = 3_000;

/** A wait that has run this long counts as slow: the UI may explain the delay. */
export const SLOW_WAIT_AFTER_MS = 3_000;
