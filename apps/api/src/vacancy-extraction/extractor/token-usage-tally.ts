import type { LlmTokenUsage } from '../../llm/interfaces/llm-token-usage.interface.js';

/**
 * Sums the token usage of the attempts of one extraction. Created per extraction and holds
 * only that call's totals.
 */
export class TokenUsageTally {
  private inputTokens = 0;
  private outputTokens = 0;

  /** @param usage - Usage of one attempt; `null` (not reported) adds nothing. */
  add(usage: LlmTokenUsage | null): void {
    if (usage === null) {
      return;
    }
    this.inputTokens += usage.inputTokens;
    this.outputTokens += usage.outputTokens;
  }

  /** @returns The sum of every added usage. */
  total(): LlmTokenUsage {
    return { inputTokens: this.inputTokens, outputTokens: this.outputTokens };
  }
}
