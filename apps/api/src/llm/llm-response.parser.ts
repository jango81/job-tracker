import { LlmClientErrorReason } from './enums/llm-client-error-reason.enum.js';
import { LlmClientError } from './llm-client.error.js';

/** Finish reason the provider reports when the answer was cut off at the token limit. */
const TRUNCATED_FINISH_REASON = 'length';

/**
 * Reads the body of a successful (2xx) provider response and returns the JSON object the
 * model wrote. Every unexpected shape is `invalid-response`. Messages never quote the body,
 * because a `JSON.parse` message echoes its input, so the parse error is dropped.
 */
export class LlmResponseParser {
  /**
   * @param body - Raw text of a 2xx response.
   * @returns The parsed content of the first choice.
   * @throws LlmClientError with reason `invalid-response`.
   */
  parse(body: string): unknown {
    const envelope = this.parseJson(body);
    const choice = this.firstChoice(envelope);
    const content = this.parseJson(this.contentOf(choice));
    if (!this.isRecord(content)) {
      throw this.invalidResponse();
    }
    return content;
  }

  /** Parses JSON text; any failure becomes `invalid-response` without the input. */
  private parseJson(text: string): unknown {
    try {
      const parsed: unknown = JSON.parse(text);
      return parsed;
    } catch {
      throw this.invalidResponse();
    }
  }

  /** Returns the first entry of `choices`, which must be an object. */
  private firstChoice(envelope: unknown): Record<string, unknown> {
    if (!this.isRecord(envelope) || !Array.isArray(envelope.choices)) {
      throw this.invalidResponse();
    }
    const choice: unknown = envelope.choices[0];
    if (!this.isRecord(choice)) {
      throw this.invalidResponse();
    }
    return choice;
  }

  /** Returns the message text of a choice, unless it was truncated or is blank. */
  private contentOf(choice: Record<string, unknown>): string {
    if (choice.finish_reason === TRUNCATED_FINISH_REASON) {
      throw this.invalidResponse();
    }
    const message = choice.message;
    if (
      !this.isRecord(message) ||
      typeof message.content !== 'string' ||
      message.content.trim() === ''
    ) {
      throw this.invalidResponse();
    }
    return message.content;
  }

  /** Narrows an unknown value to a plain object (arrays and `null` are excluded). */
  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  /** The one error for every shape problem. Callers may retry on this reason. */
  private invalidResponse(): LlmClientError {
    return new LlmClientError(LlmClientErrorReason.INVALID_RESPONSE);
  }
}
