import { DomainException } from '../domain.exception.js';
import { ErrorType } from '../enums/error-type.enum.js';

/**
 * The caller sent too many requests. The problem document carries `retryAfterSeconds`
 * and the response gets the matching `Retry-After` header.
 */
export class RateLimitedException extends DomainException {
  /** Smallest wait announced to clients, so they never retry immediately. */
  private static readonly MIN_RETRY_AFTER_SECONDS = 1;

  readonly errorType = ErrorType.RATE_LIMITED;

  /** Whole seconds until the client may retry; always at least 1. */
  readonly retryAfterSeconds: number;

  /**
   * @param retryAfterSeconds - Time until the limit resets, in seconds. Fractions are
   * rounded up; values below 1 or not finite become 1.
   * @param detail - Explanation of this occurrence, safe to show to the client.
   */
  constructor(retryAfterSeconds: number, detail?: string) {
    super(detail);
    this.retryAfterSeconds = Number.isFinite(retryAfterSeconds)
      ? Math.max(
          RateLimitedException.MIN_RETRY_AFTER_SECONDS,
          Math.ceil(retryAfterSeconds),
        )
      : RateLimitedException.MIN_RETRY_AFTER_SECONDS;
  }
}
