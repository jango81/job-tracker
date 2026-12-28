import { LlmClient } from '@/llm/llm-client.js';
import type { LlmJsonRequest } from '@/llm/interfaces/llm-json-request.interface.js';
import type { LlmJsonResult } from '@/llm/interfaces/llm-json-result.interface.js';

/** A queued reply that never comes: the call waits until the caller cancels. */
export const HANG = 'hang';

/** One queued reply: a result, an error to throw, or `HANG`. */
export type FakeLlmReply = LlmJsonResult | Error | typeof HANG;

/**
 * An `LlmClient` double that answers from a queue, in order, and records every request.
 * Replaces the provider in unit tests, so no network is used.
 */
export class FakeLlmClient extends LlmClient {
  readonly isConfigured: boolean = true;
  readonly model: string | null = 'fake-model';

  /** Requests received so far, in order. */
  readonly requests: LlmJsonRequest[] = [];

  private readonly replies: FakeLlmReply[] = [];

  /** @param replies - Answers for the next calls, in order. */
  queue(...replies: FakeLlmReply[]): void {
    this.replies.push(...replies);
  }

  /**
   * @throws Error when no reply is queued, so a test that makes too many calls fails.
   */
  async completeJson(
    request: LlmJsonRequest,
    signal: AbortSignal,
  ): Promise<LlmJsonResult> {
    this.requests.push(request);
    const reply = this.replies.shift();
    if (reply === undefined) {
      throw new Error('FakeLlmClient: no reply queued');
    }
    if (reply === HANG) {
      return this.waitForAbort(signal);
    }
    if (reply instanceof Error) {
      throw reply;
    }
    return reply;
  }

  /** Rejects with the caller's abort reason when the signal fires. */
  private waitForAbort(signal: AbortSignal): Promise<never> {
    return new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), {
        once: true,
      });
    });
  }
}
