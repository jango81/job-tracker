import type { LlmTokenUsage } from '@/llm/interfaces/llm-token-usage.interface.js';

/**
 * Receives the facts of an extraction while it runs, so that a timeout or a disconnect during a
 * model call does not lose the attempts and tokens already spent. The extractor calls it; the
 * caller implements it.
 */
export interface VacancyExtractionProgress {
  /** Called right before each model call, so the attempt is counted even if the call never returns. */
  attemptStarted(): void;

  /** Called for every usage the provider reports, including the usage of failed attempts. */
  usageReported(usage: LlmTokenUsage): void;
}
