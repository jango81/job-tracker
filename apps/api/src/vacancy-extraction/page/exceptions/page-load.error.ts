import type { PageFailureReason } from '../enums/page-failure-reason.enum.js';

/**
 * Internal failure of an outbound page request. It is not a domain exception: it tells
 * an internal address from a dead link, so it must never reach the API client. The
 * message holds only the reason, never the URL, the address or the page text.
 */
export class PageLoadError extends Error {
  override readonly name = 'PageLoadError';

  /**
   * @param reason - Why the page could not be loaded.
   * @param status - HTTP status, only for `PageFailureReason.BAD_STATUS`.
   */
  constructor(
    readonly reason: PageFailureReason,
    readonly status?: number,
  ) {
    super(`page load failed: ${reason}`);
  }
}
