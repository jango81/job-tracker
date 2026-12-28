import type { LlmClientErrorReason } from './enums/llm-client-error-reason.enum.js';

/**
 * A failed LLM call. It is not a `DomainException`: turning it into an HTTP response is the
 * caller's job. The message is built only from the reason, status and code, so the key, the
 * URL, the request text and the response body never reach it.
 *
 * It deliberately has no `cause`. The log serializer writes causes, and the cause of a parse
 * failure quotes the response body.
 */
export class LlmClientError extends Error {
  /** Why the call failed. */
  readonly reason: LlmClientErrorReason;

  /** HTTP status of an `http-status` failure. */
  readonly status: number | undefined;

  /** Machine error code of a `network` failure, for example `ECONNREFUSED`. */
  readonly code: string | undefined;

  /**
   * @param reason - Why the call failed.
   * @param details - Status or network code, when the reason has one.
   */
  constructor(
    reason: LlmClientErrorReason,
    details: { readonly status?: number; readonly code?: string } = {},
  ) {
    super(
      `LLM request failed: ${reason}` +
        (details.status === undefined ? '' : `, status ${details.status}`) +
        (details.code === undefined ? '' : `, code ${details.code}`),
    );
    this.name = 'LlmClientError';
    this.reason = reason;
    this.status = details.status;
    this.code = details.code;
  }
}
