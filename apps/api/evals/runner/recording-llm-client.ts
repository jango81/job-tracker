import { LlmClient } from '@/llm/llm-client.js';
import type { LlmJsonRequest } from '@/llm/interfaces/llm-json-request.interface.js';
import type { LlmJsonResult } from '@/llm/interfaces/llm-json-result.interface.js';

/**
 * Passes every call to the real client and keeps the raw answer of each attempt, so the
 * eval can read the model's values before the production check and cleaning. One instance per run.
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

  /** @returns The content of the last recorded answer as the model wrote it, or `null` when there is none. */
  lastAnswer(): unknown {
    return this.contents.at(-1) ?? null;
  }

  /** @returns Number of successful answers recorded so far. */
  answerCount(): number {
    return this.contents.length;
  }
}
