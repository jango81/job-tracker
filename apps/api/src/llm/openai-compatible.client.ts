import { LlmClientErrorReason } from './enums/llm-client-error-reason.enum.js';
import { LlmClient } from './llm-client.js';
import { LlmClientError } from './llm-client.error.js';
import { LLM_REQUEST } from './llm.constants.js';
import type { LlmClientOptions } from './interfaces/llm-client-options.interface.js';
import type { LlmConnectionSettings } from './interfaces/llm-connection-settings.interface.js';
import type { LlmJsonRequest } from './interfaces/llm-json-request.interface.js';
import { LlmResponseParser } from './llm-response.parser.js';

/** A machine error code such as `ECONNREFUSED`. Anything else is dropped rather than returned. */
const ERROR_CODE_PATTERN = /^[A-Z0-9_]{1,64}$/;

/**
 * Calls any provider that speaks the OpenAI chat completions API (DeepSeek, OpenAI, a local
 * model server). It sends one request per call, with no retries, and maps every failure to an
 * `LlmClientError` reason. It logs nothing: the key, the request text and the response body
 * must never reach a log or an error.
 */
export class OpenAiCompatibleClient implements LlmClient {
  /** `true` when the key, base URL and model are all set. */
  readonly isConfigured: boolean;

  /** Request settings, present only when the client is configured. */
  private readonly connection: LlmConnectionSettings | undefined;

  /**
   * @param options - Connection settings and the time limit of one attempt.
   * @param parser - Reads a successful response body.
   */
  constructor(
    private readonly options: LlmClientOptions,
    private readonly parser: LlmResponseParser,
  ) {
    const { apiKey, baseUrl, model } = options;
    this.connection =
      apiKey !== undefined && baseUrl !== undefined && model !== undefined
        ? {
            apiKey,
            endpoint: `${baseUrl}${LLM_REQUEST.CHAT_COMPLETIONS_PATH}`,
            model,
          }
        : undefined;
    this.isConfigured = this.connection !== undefined;
  }

  /**
   * Sends one JSON request and returns the parsed content. The time limit covers the headers
   * and the body, and a caller cancellation wins over it.
   *
   * @param request - The chat messages and the output token limit.
   * @param signal - Caller cancellation. An already aborted signal sends nothing.
   * @returns The parsed content of the first choice.
   * @throws The caller's `signal.reason`, unchanged, when the caller cancelled.
   * @throws LlmClientError with reason `not-configured`, `timeout`, `network`, `http-status`
   * or `invalid-response`.
   */
  async completeJson(
    request: LlmJsonRequest,
    signal: AbortSignal,
  ): Promise<unknown> {
    const connection = this.connection;
    if (connection === undefined) {
      throw new LlmClientError(LlmClientErrorReason.NOT_CONFIGURED);
    }
    if (signal.aborted) {
      throw signal.reason;
    }

    const timeout = AbortSignal.timeout(this.options.timeoutMs);
    let text: string;
    try {
      text = await this.send(
        connection,
        request,
        AbortSignal.any([signal, timeout]),
      );
    } catch (error: unknown) {
      this.throwFailure(error, signal, timeout);
    }
    return this.parser.parse(text);
  }

  /**
   * Posts the request and reads the body of a 2xx response. Redirects are refused, so the
   * key and the text never go to another host.
   */
  private async send(
    connection: LlmConnectionSettings,
    request: LlmJsonRequest,
    signal: AbortSignal,
  ): Promise<string> {
    const response = await fetch(connection.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${connection.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(this.requestBody(connection, request)),
      redirect: 'error',
      signal,
    });
    if (!response.ok) {
      await this.discardBody(response);
      throw new LlmClientError(LlmClientErrorReason.HTTP_STATUS, {
        status: response.status,
      });
    }
    return response.text();
  }

  /**
   * Builds the request body. The extra parameters go first, so the fixed fields always win
   * and a configured extra body can never replace the model, messages, format or token limit.
   */
  private requestBody(
    connection: LlmConnectionSettings,
    request: LlmJsonRequest,
  ): Record<string, unknown> {
    return {
      ...this.options.extraBody,
      model: connection.model,
      messages: request.messages.map((message) => ({
        role: message.role,
        content: message.content,
      })),
      response_format: { type: 'json_object' },
      max_tokens: request.maxTokens,
    };
  }

  /**
   * Maps a failed attempt to the error to throw. The caller's cancellation is checked first,
   * so it always surfaces as its own reason; then our own time limit; then the transport.
   *
   * @throws Always: the caller's reason, or an `LlmClientError`.
   */
  private throwFailure(
    error: unknown,
    signal: AbortSignal,
    timeout: AbortSignal,
  ): never {
    if (signal.aborted) {
      throw signal.reason;
    }
    if (error instanceof LlmClientError) {
      throw error;
    }
    if (timeout.aborted) {
      throw new LlmClientError(LlmClientErrorReason.TIMEOUT);
    }
    throw new LlmClientError(LlmClientErrorReason.NETWORK, {
      code: this.errorCodeOf(error),
    });
  }

  /**
   * Reads the machine code of a transport failure. undici puts it on `error.cause`. The code
   * is returned only when it looks like a code, so no other text can leak through it.
   */
  private errorCodeOf(error: unknown): string | undefined {
    const cause: unknown = error instanceof Error ? error.cause : undefined;
    if (typeof cause !== 'object' || cause === null) {
      return undefined;
    }
    const code: unknown = Reflect.get(cause, 'code');
    return typeof code === 'string' && ERROR_CODE_PATTERN.test(code)
      ? code
      : undefined;
  }

  /**
   * Frees the connection of an error response without reading its body. A failing cancel is
   * ignored, because the status is the error that matters.
   */
  private async discardBody(response: Response): Promise<void> {
    try {
      await response.body?.cancel();
    } catch {
      // The HTTP status error is more useful than a failed cancel, so it is kept.
    }
  }
}
