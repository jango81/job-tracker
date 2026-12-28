import type { LlmTokenUsage } from '@/llm/interfaces/llm-token-usage.interface.js';
import type { VacancyExtractionProgress } from '@/vacancy-extraction/interfaces/vacancy-extraction-progress.interface.js';

/**
 * Progress object of the eval. The eval reads the attempts and the tokens from the result and the
 * error of each run, so nothing is kept here.
 */
export class UnrecordedExtractionProgress implements VacancyExtractionProgress {
  attemptStarted(): void {
    // Nothing to keep: the result and the error carry the attempt count.
  }

  usageReported(_usage: LlmTokenUsage): void {
    // Nothing to keep: the result and the error carry the summed usage.
  }
}
