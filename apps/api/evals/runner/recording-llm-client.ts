import { LlmClient } from '@/llm/llm-client.js';
import type { LlmJsonRequest } from '@/llm/interfaces/llm-json-request.interface.js';
import type { LlmJsonResult } from '@/llm/interfaces/llm-json-result.interface.js';

/**
 * Passes every call to the real client and keeps the content of the last successful answer, so
 * the eval can read the model's values before the production check and cleaning. One instance per run.
 */
export class RecordingLlmClient extends LlmClient {
  readonly isConfigured: boolean;
  readonly model: string | null;

  private lastContent: unknown = null;

  /** @param inner - The real client that makes the calls. */
  constructor(private readonly inner: LlmClient) {
    super();
    this.isConfigured = inner.isConfigured;
    this.model = inner.model;
  }

  /** Forwards the call unchanged and keeps the content of a successful answer. */
  async completeJson(
    request: LlmJsonRequest,
    signal: AbortSignal,
  ): Promise<LlmJsonResult> {
    const result = await this.inner.completeJson(request, signal);
    this.lastContent = result.content;
    return result;
  }

  /** @returns The content of the last successful answer as the model wrote it, or `null` when there is none. */
  lastAnswer(): unknown {
    return this.lastContent;
  }
}
