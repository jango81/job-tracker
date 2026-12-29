import { RateLimitedException } from '@/exceptions/generic/rate-limited.exception.js';

/**
 * `Retry-After` of a second extraction while the first one of the same user is still running.
 * It is short, because the running one ends by its own deadline or by the client's disconnect.
 */
const ALREADY_RUNNING_RETRY_AFTER_SECONDS = 5;

/** Neutral detail of that refusal; it says nothing about other users or the system. */
const ALREADY_RUNNING_DETAIL =
  'A vacancy extraction is already running for you. Try again shortly.';

/**
 * The user already has a vacancy extraction running or queued. It is a `rate-limited` problem
 * with a short `Retry-After`, but its cause differs from the daily limits, so the log can tell
 * them apart.
 */
export class ExtractionAlreadyRunningException extends RateLimitedException {
  constructor() {
    super(ALREADY_RUNNING_RETRY_AFTER_SECONDS, ALREADY_RUNNING_DETAIL);
  }
}
