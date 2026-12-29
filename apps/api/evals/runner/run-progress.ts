import type { LlmTokenUsage } from '@/llm/interfaces/llm-token-usage.interface.js';
import type { VacancyExtractionProgress } from '@/vacancy-extraction/interfaces/vacancy-extraction-progress.interface.js';

/**
 * Counts the model calls and the tokens of one eval run while the extraction runs. The eval
 * reads them from here, so a run that fails still reports what it spent. One instance per run.
 */
export class RunProgress implements VacancyExtractionProgress {
  private attempts = 0;
  private inputTokens = 0;
  private outputTokens = 0;

  /** Counts the call before it is sent. */
  attemptStarted(): void {
    this.attempts += 1;
  }

  /** Adds the tokens of one provider usage report. */
  usageReported(usage: LlmTokenUsage): void {
    this.inputTokens += usage.inputTokens;
    this.outputTokens += usage.outputTokens;
  }

  /** @returns Number of model calls started so far. */
  attemptCount(): number {
    return this.attempts;
  }

  /** @returns The tokens of every reported usage, summed. Zero when none was reported. */
  totalUsage(): LlmTokenUsage {
    return {
      inputTokens: this.inputTokens,
      outputTokens: this.outputTokens,
    };
  }
}
