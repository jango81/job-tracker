/**
 * Why an LLM call failed. Callers branch on it; only `INVALID_RESPONSE` is safe to retry,
 * because the other reasons come from configuration or transport and repeat the same way.
 */
export enum LlmClientErrorReason {
  /** The key, base URL or model is missing. No request was sent. */
  NOT_CONFIGURED = 'not-configured',

  /** The client's own time limit passed before the response was fully read. */
  TIMEOUT = 'timeout',

  /** The connection failed or was refused, including a redirect, which is never followed. */
  NETWORK = 'network',

  /** The provider answered with a non-2xx status. The body is not read. */
  HTTP_STATUS = 'http-status',

  /**
   * A 2xx answer that does not hold a usable JSON object: a malformed envelope, empty
   * content, content that is not JSON, or a truncated answer (`finish_reason` `length`).
   */
  INVALID_RESPONSE = 'invalid-response',
}
