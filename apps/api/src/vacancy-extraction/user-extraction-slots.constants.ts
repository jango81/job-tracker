/**
 * `Retry-After` of a second extraction while the first one of the same user is still running.
 * It is short, because the running one ends by its own deadline or by the client's disconnect.
 */
export const ALREADY_RUNNING_RETRY_AFTER_SECONDS = 5;

/** Neutral detail of that refusal; it says nothing about other users or the system. */
export const ALREADY_RUNNING_DETAIL =
  'A vacancy extraction is already running for you. Try again shortly.';
