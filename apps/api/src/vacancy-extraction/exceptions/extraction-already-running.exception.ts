import { RateLimitedException } from '@/exceptions/generic/rate-limited.exception.js';
import {
  ALREADY_RUNNING_DETAIL,
  ALREADY_RUNNING_RETRY_AFTER_SECONDS,
} from '../user-extraction-slots.constants.js';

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
