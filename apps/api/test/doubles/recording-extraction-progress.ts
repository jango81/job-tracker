import type { LlmTokenUsage } from '@/llm/interfaces/llm-token-usage.interface.js';
import type { VacancyExtractionProgress } from '@/vacancy-extraction/interfaces/vacancy-extraction-progress.interface.js';

/** Counts the attempts and keeps the usages an extraction reports, for assertions. */
export class RecordingExtractionProgress implements VacancyExtractionProgress {
  /** Attempts started, in call order. */
  attempts = 0;

  /** Usages reported, in order, failed attempts included. */
  readonly usages: LlmTokenUsage[] = [];

  attemptStarted(): void {
    this.attempts += 1;
  }

  usageReported(usage: LlmTokenUsage): void {
    this.usages.push(usage);
  }
}
