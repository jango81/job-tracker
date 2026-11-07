import { Injectable, type ExecutionContext } from '@nestjs/common';
import {
  ThrottlerGuard,
  type ThrottlerLimitDetail,
  type ThrottlerRequest,
} from '@nestjs/throttler';
import { DomainException } from '@/exceptions/domain.exception.js';
import { DependencyUnavailableException } from '@/exceptions/generic/dependency-unavailable.exception.js';
import { RateLimitedException } from '@/exceptions/generic/rate-limited.exception.js';

/**
 * Global rate limit guard. It throws domain exceptions instead of Nest's
 * `ThrottlerException`, so a blocked request becomes a `rate-limited` problem with
 * `Retry-After`, and it fails closed: when the counter storage (Redis) fails, the
 * request is rejected with `service-unavailable` rather than let through unlimited.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  /**
   * Counts the request and rejects it when the limit is reached.
   *
   * @throws RateLimitedException when the client is over the limit.
   * @throws DependencyUnavailableException when the storage fails; the original error
   * is kept as `cause` for the log.
   */
  protected override async handleRequest(
    requestProps: ThrottlerRequest,
  ): Promise<boolean> {
    try {
      return await super.handleRequest(requestProps);
    } catch (error: unknown) {
      if (error instanceof DomainException) {
        throw error;
      }
      throw new DependencyUnavailableException(undefined, { cause: error });
    }
  }

  /**
   * Rejects a blocked request. `timeToBlockExpire` is in seconds (the Redis storage
   * rounds the remaining block time up to whole seconds).
   */
  protected override throwThrottlingException(
    _context: ExecutionContext,
    detail: ThrottlerLimitDetail,
  ): Promise<void> {
    return Promise.reject(new RateLimitedException(detail.timeToBlockExpire));
  }
}
