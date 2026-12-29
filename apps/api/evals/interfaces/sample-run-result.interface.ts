import type { LlmTokenUsage } from '@/llm/interfaces/llm-token-usage.interface.js';
import type { VacancyDraft } from '@/vacancy-extraction/interfaces/vacancy-draft.interface.js';
import type { RawAnswer } from './raw-answer.interface.js';

/** What one extraction of one sample produced, before any scoring. */
export interface SampleRunResult extends RawAnswer {
  readonly sampleId: string;
  readonly runIndex: number;
  /** The draft after production cleaning, or `null` for no vacancy or no call. */
  readonly draft: VacancyDraft | null;
  /** `true` when the page had too little content and the model was not called. */
  readonly notSent: boolean;
  /** Why the extraction failed, or `null`. Never page text. */
  readonly errorReason: string | null;
  /** Model calls made. */
  readonly attempts: number;
  readonly durationMs: number;
  readonly usage: LlmTokenUsage;
  /** Text of the page the value checks use: title, visible text and `JobPosting` values. */
  readonly pageSources: readonly string[];
}
