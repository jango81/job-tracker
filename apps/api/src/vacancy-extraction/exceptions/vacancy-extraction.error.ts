import type { LlmClientError } from '../../llm/llm-client.error.js';
import type { LlmTokenUsage } from '../../llm/interfaces/llm-token-usage.interface.js';
import type { VacancyExtractionFailureReason } from '../enums/vacancy-extraction-failure-reason.enum.js';
import type { VacancyExtractionErrorDetails } from '../interfaces/vacancy-extraction-error-details.interface.js';

/**
 * The model could not produce a usable answer after the last attempt. It carries the tokens
 * spent on every attempt, so the caller can still log them. The message never contains page
 * text, the prompt or the answer.
 */
export class VacancyExtractionError extends Error {
  override readonly name = 'VacancyExtractionError';

  /** Why the last attempt failed. */
  readonly reason: VacancyExtractionFailureReason;

  /** The model call error of the last attempt, or `null` for an invalid answer. */
  readonly llmError: LlmClientError | null;

  /** Tokens of all attempts that reported usage. */
  readonly usage: LlmTokenUsage;

  /** Number of model calls made. */
  readonly attempts: number;

  /** @param details - Reason, cause and the spent tokens. */
  constructor(details: VacancyExtractionErrorDetails) {
    super('vacancy extraction failed');
    this.reason = details.reason;
    this.llmError = details.llmError;
    this.usage = details.usage;
    this.attempts = details.attempts;
  }
}
