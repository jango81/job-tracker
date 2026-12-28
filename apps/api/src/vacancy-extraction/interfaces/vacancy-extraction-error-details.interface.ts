import type { LlmClientError } from '../../llm/llm-client.error.js';
import type { LlmTokenUsage } from '../../llm/interfaces/llm-token-usage.interface.js';
import type { VacancyExtractionFailureReason } from '../enums/vacancy-extraction-failure-reason.enum.js';

/** What a failed extraction reports, so the caller can log the spent tokens. */
export interface VacancyExtractionErrorDetails {
  /** Why the last attempt failed. */
  readonly reason: VacancyExtractionFailureReason;

  /** The model call error of the last attempt; `null` for an invalid answer. */
  readonly llmError: LlmClientError | null;

  /** Tokens of all attempts that reported usage. */
  readonly usage: LlmTokenUsage;

  /** Number of model calls made. */
  readonly attempts: number;
}
