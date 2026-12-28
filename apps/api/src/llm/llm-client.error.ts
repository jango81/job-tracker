import type { LlmClientErrorReason } from './enums/llm-client-error-reason.enum.js';
import type { LlmTokenUsage } from './interfaces/llm-token-usage.interface.js';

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
   * Tokens the provider reported for the failed call. Set only for `invalid-response`
   * when the envelope held a well-formed usage object, so the caller can still log the
   * tokens that were spent; `null` otherwise.
   */
  readonly usage: LlmTokenUsage | null;

  /**
   * @param reason - Why the call failed.
   * @param details - Status, network code and usage, when the reason has them.
   */
  constructor(
    reason: LlmClientErrorReason,
    details: {
      readonly status?: number;
      readonly code?: string;
      readonly usage?: LlmTokenUsage | null;
    } = {},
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
    this.usage = details.usage ?? null;
  }
}
