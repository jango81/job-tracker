/**
 * Settings of an OpenAI-compatible client. Each connection value is optional because the
 * feature is off without them; the client is then not configured.
 */
export interface LlmClientOptions {
  /** Bearer token sent to the provider. Never logged and never placed in an error. */
  readonly apiKey?: string;

  /** Base URL of the provider API, without a trailing slash, for example `https://host/v1`. */
  readonly baseUrl?: string;

  /** Model name sent with every request. */
  readonly model?: string;

  /**
   * Extra provider parameters merged into the request body. They go in first, so the fixed
   * fields (`model`, `messages`, `response_format`, `max_tokens`) always win.
   */
  readonly extraBody?: Readonly<Record<string, unknown>>;

  /** Time limit of one attempt in milliseconds. Tests use a short one. */
  readonly timeoutMs: number;
}
