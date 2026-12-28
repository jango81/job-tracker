import { LlmClientErrorReason } from './enums/llm-client-error-reason.enum.js';
import { LlmClientError } from './llm-client.error.js';
import type { LlmJsonResult } from './interfaces/llm-json-result.interface.js';
import type { LlmTokenUsage } from './interfaces/llm-token-usage.interface.js';

/** Finish reason the provider reports when the answer was cut off at the token limit. */
const TRUNCATED_FINISH_REASON = 'length';

/**
 * Reads the body of a successful (2xx) provider response and returns the JSON object the
 * model wrote, with its token usage. Every unexpected shape is `invalid-response`; the usage
 * is attached to that error when the envelope had a well-formed one. Messages never quote the
 * body, because a `JSON.parse` message echoes its input, so the parse error is dropped.
 */
export class LlmResponseParser {
  /**
   * @param body - Raw text of a 2xx response.
   * @returns The parsed content of the first choice and the token usage, `null` if absent.
   * @throws LlmClientError with reason `invalid-response`.
   */
  parse(body: string): LlmJsonResult {
    const envelope = this.parseJson(body, null);
    const usage = this.usageOf(envelope);
    const choice = this.firstChoice(envelope, usage);
    const content = this.parseJson(this.contentOf(choice, usage), usage);
    if (!this.isRecord(content)) {
      throw this.invalidResponse(usage);
    }
    return { content, usage };
  }

  /** Parses JSON text; any failure becomes `invalid-response` without the input. */
  private parseJson(text: string, usage: LlmTokenUsage | null): unknown {
    try {
      const parsed: unknown = JSON.parse(text);
      return parsed;
    } catch {
      throw this.invalidResponse(usage);
    }
  }

  /**
   * Reads `usage.prompt_tokens` and `usage.completion_tokens`. Both must be non-negative
   * safe integers; anything else, including a missing object, is `null` and never an error.
   */
  private usageOf(envelope: unknown): LlmTokenUsage | null {
    if (!this.isRecord(envelope) || !this.isRecord(envelope.usage)) {
      return null;
    }
    const { prompt_tokens: input, completion_tokens: output } = envelope.usage;
    if (!this.isCount(input) || !this.isCount(output)) {
      return null;
    }
    return { inputTokens: input, outputTokens: output };
  }

  /** Returns the first entry of `choices`, which must be an object. */
  private firstChoice(
    envelope: unknown,
    usage: LlmTokenUsage | null,
  ): Record<string, unknown> {
    if (!this.isRecord(envelope) || !Array.isArray(envelope.choices)) {
      throw this.invalidResponse(usage);
    }
    const choice: unknown = envelope.choices[0];
    if (!this.isRecord(choice)) {
      throw this.invalidResponse(usage);
    }
    return choice;
  }

  /** Returns the message text of a choice, unless it was truncated or is blank. */
  private contentOf(
    choice: Record<string, unknown>,
    usage: LlmTokenUsage | null,
  ): string {
    if (choice.finish_reason === TRUNCATED_FINISH_REASON) {
      throw this.invalidResponse(usage);
    }
    const message = choice.message;
    if (
      !this.isRecord(message) ||
      typeof message.content !== 'string' ||
      message.content.trim() === ''
    ) {
      throw this.invalidResponse(usage);
    }
    return message.content;
  }

  /** Narrows an unknown value to a plain object (arrays and `null` are excluded). */
  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  /** A token count: a non-negative safe integer. */
  private isCount(value: unknown): value is number {
    return (
      typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    );
  }

  /**
   * The one error for every shape problem. Callers may retry on this reason. The usage is
   * kept on the error so that the tokens of a failed call can still be logged.
   */
  private invalidResponse(usage: LlmTokenUsage | null): LlmClientError {
    return new LlmClientError(LlmClientErrorReason.INVALID_RESPONSE, { usage });
  }
}
