import { LlmClient } from '@/llm/llm-client.js';
import type { LlmJsonRequest } from '@/llm/interfaces/llm-json-request.interface.js';
import type { LlmJsonResult } from '@/llm/interfaces/llm-json-result.interface.js';

/**
 * Passes every call to the real client and keeps the raw answer of each attempt, so the
 * eval can read the model's notes before the production cleaning. One instance per run.
 */
export class RecordingLlmClient extends LlmClient {
  readonly isConfigured: boolean;
  readonly model: string | null;

  private readonly contents: unknown[] = [];

  /** @param inner - The real client that makes the calls. */
  constructor(private readonly inner: LlmClient) {
    super();
    this.isConfigured = inner.isConfigured;
    this.model = inner.model;
  }

  /** Forwards the call unchanged and records the content of a successful answer. */
  async completeJson(
    request: LlmJsonRequest,
    signal: AbortSignal,
  ): Promise<LlmJsonResult> {
    const result = await this.inner.completeJson(request, signal);
    this.contents.push(result.content);
    return result;
  }

  /**
   * @param field - A text field of the answer.
   * @returns The text of `field` in the last recorded answer, or `null` when there is none.
   */
  lastField(field: 'company' | 'role' | 'notes'): string | null {
    const last: unknown = this.contents.at(-1);
    if (typeof last !== 'object' || last === null) {
      return null;
    }
    const value = Reflect.get(last, field);
    return typeof value === 'string' ? value : null;
  }

  /** @returns Number of successful answers recorded so far. */
  answerCount(): number {
    return this.contents.length;
  }
}
