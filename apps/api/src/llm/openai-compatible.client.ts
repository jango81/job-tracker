import { LlmClientErrorReason } from './enums/llm-client-error-reason.enum.js';
import { LlmClient } from './llm-client.js';
import { LlmClientError } from './llm-client.error.js';
import { LLM_REQUEST } from './llm.constants.js';
import type { LlmClientOptions } from './interfaces/llm-client-options.interface.js';
import type { LlmConnectionSettings } from './interfaces/llm-connection-settings.interface.js';
import type { LlmJsonRequest } from './interfaces/llm-json-request.interface.js';
import type { LlmJsonResult } from './interfaces/llm-json-result.interface.js';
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

  /** Model name sent with every request, or `null` when the client is not configured. */
  readonly model: string | null;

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
    this.model = this.connection?.model ?? null;
  }

  /**
   * Sends one JSON request and returns the parsed content. The time limit covers the headers
   * and the body, and a caller cancellation wins over it.
   *
   * @param request - The chat messages and the output token limit.
   * @param signal - Caller cancellation. An already aborted signal sends nothing.
   * @returns The parsed content of the first choice and its token usage.
   * @throws The caller's `signal.reason`, unchanged, when the caller cancelled.
   * @throws LlmClientError with reason `not-configured`, `timeout`, `network`, `http-status`
   * or `invalid-response`.
   */
  async completeJson(
    request: LlmJsonRequest,
    signal: AbortSignal,
  ): Promise<LlmJsonResult> {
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
    return this.readBody(response);
  }

  /**
   * Reads the body as a stream and stops above `MAX_RESPONSE_BYTES`. The count is taken
   * after decompression, so the limit holds even when a small compressed body expands. A
   * missing body counts as empty text, which the parser then rejects. A character split
   * across two chunks is kept intact because `TextDecoder` runs in streaming mode.
   *
   * @throws LlmClientError with reason `invalid-response` when the body is too large.
   */
  private async readBody(response: Response): Promise<string> {
    if (response.body === null) {
      return '';
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let text = '';
    let bytes = 0;
    let chunk = await reader.read();
    while (!chunk.done) {
      bytes += chunk.value.byteLength;
      if (bytes > LLM_REQUEST.MAX_RESPONSE_BYTES) {
        await this.cancelQuietly(reader);
        throw new LlmClientError(LlmClientErrorReason.INVALID_RESPONSE);
      }
      text += decoder.decode(chunk.value, { stream: true });
      chunk = await reader.read();
    }
    return text + decoder.decode();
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
   * Frees the connection of an error response without reading its body.
   */
  private async discardBody(response: Response): Promise<void> {
    if (response.body !== null) {
      await this.cancelQuietly(response.body);
    }
  }

  /**
   * Cancels a body stream. A failing cancel is ignored, because the error the caller is about
   * to throw (a status or a size limit) is the one that matters.
   */
  private async cancelQuietly(body: {
    cancel(): Promise<void>;
  }): Promise<void> {
    try {
      await body.cancel();
    } catch {
      // The error being reported is more useful than a failed cancel, so it is kept.
    }
  }
}
