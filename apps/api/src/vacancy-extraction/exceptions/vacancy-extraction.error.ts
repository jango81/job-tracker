import type { LlmClientError } from '@/llm/llm-client.error.js';
import type { VacancyExtractionFailureReason } from '../enums/vacancy-extraction-failure-reason.enum.js';

/**
 * The model could not produce a usable answer after the last attempt. The message never contains
 * page text, the prompt or the answer. The attempts and tokens are reported through the progress
 * object, not here.
 */
export class VacancyExtractionError extends Error {
  override readonly name = 'VacancyExtractionError';

  /** Why the last attempt failed. */
  readonly reason: VacancyExtractionFailureReason;

  /** The model call error of the last attempt, or `null` for an invalid answer. */
  readonly llmError: LlmClientError | null;

  /**
   * @param reason - Why the last attempt failed.
   * @param llmError - The model call error of the last attempt, or `null` for an invalid answer.
   */
  constructor(
    reason: VacancyExtractionFailureReason,
    llmError: LlmClientError | null,
  ) {
    super('vacancy extraction failed');
    this.reason = reason;
    this.llmError = llmError;
  }
}
