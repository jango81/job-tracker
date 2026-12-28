import type { LlmJsonRequest } from './interfaces/llm-json-request.interface.js';
import type { LlmJsonResult } from './interfaces/llm-json-result.interface.js';

/**
 * Provider-neutral client for a chat model that answers with one JSON object. Callers
 * depend on this class, which is also the Nest injection token, and never on a provider.
 * It holds no logic, so the implementation and test doubles can replace it.
 */
export abstract class LlmClient {
  /**
   * `true` when the API key, base URL and model are all configured. A client that is not
   * configured never sends a request.
   */
  abstract readonly isConfigured: boolean;

  /**
   * Model name the client sends, or `null` when it is not configured. Only for logs; it is
   * not a secret, but it is never used to build a request by the caller.
   */
  abstract readonly model: string | null;

  /**
   * Sends one request and returns the JSON object the model wrote, with the token usage of
   * the call. Retries are the caller's decision; the client does not retry.
   *
   * @param request - The chat messages and the output token limit.
   * @param signal - Cancels the request in flight. The caller's `signal.reason` is thrown
   * unchanged when it cancels, so the caller can tell cancellation from a provider failure.
   * @returns The parsed content of the first choice, not yet validated against any schema,
   * and the token usage (`null` when the provider reported none).
   * @throws LlmClientError for every provider or transport failure, with its reason.
   */
  abstract completeJson(
    request: LlmJsonRequest,
    signal: AbortSignal,
  ): Promise<LlmJsonResult>;
}
