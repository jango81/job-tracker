/** Settings of the HTTP request to the LLM provider. */
export const LLM_REQUEST = {
  /**
   * Time limit of one attempt, covering the headers and reading the body. Bounds how long a
   * stalled provider can hold a caller; the caller decides whether to try again.
   */
  TIMEOUT_MS: 15_000,

  /** Path appended to the configured base URL, following the OpenAI-compatible API. */
  CHAT_COMPLETIONS_PATH: '/chat/completions',

  /**
   * Largest response body read, counted after decompression. A bigger answer is cut off and
   * reported as invalid, so a small compressed body cannot expand into unbounded memory.
   */
  MAX_RESPONSE_BYTES: 1_048_576,
} as const;
