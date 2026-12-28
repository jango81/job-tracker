import type { LlmTokenUsage } from '../../llm/interfaces/llm-token-usage.interface.js';
import type { VacancyDraft } from './vacancy-draft.interface.js';

/** Outcome of a successful extraction, including the page that had no single vacancy. */
export interface VacancyExtractionResult {
  /** The draft, or `null` when the page holds no single vacancy. */
  readonly draft: VacancyDraft | null;

  /** Tokens of every attempt that reported usage, summed. Zero when none did. */
  readonly usage: LlmTokenUsage;

  /** Number of model calls made, 1 or 2. */
  readonly attempts: number;
}
