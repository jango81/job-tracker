/** The values a request needs, present only when the client is configured. */
export interface LlmConnectionSettings {
  /** Bearer token for the `Authorization` header. */
  readonly apiKey: string;

  /** Full URL of the chat completions endpoint. */
  readonly endpoint: string;

  /** Model name for the request body. */
  readonly model: string;
}
