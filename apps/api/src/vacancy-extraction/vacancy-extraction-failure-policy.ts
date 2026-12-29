import { DependencyUnavailableException } from '@/exceptions/generic/dependency-unavailable.exception.js';
import { RateLimitedException } from '@/exceptions/generic/rate-limited.exception.js';
import { Injectable } from '@nestjs/common';
import { ExtractionLogResult } from './enums/extraction-log-result.enum.js';
import { ExtractionAlreadyRunningException } from './exceptions/extraction-already-running.exception.js';
import { ExtractionBusyException } from './exceptions/extraction-busy.exception.js';
import { ExtractionTimeoutError } from './exceptions/extraction-timeout.error.js';
import { ExtractionUnavailableTodayException } from './exceptions/extraction-unavailable-today.exception.js';
import { VacancyExtractionError } from './exceptions/vacancy-extraction.error.js';
import { VacancyNotRecognizedException } from './exceptions/vacancy-not-recognized.exception.js';
import { VacancyPageUnavailableException } from './exceptions/vacancy-page-unavailable.exception.js';

/** What a failed extraction means for the log and the attempt. */
interface ExtractionFailureDecision {
  /** The result to log. */
  readonly result: ExtractionLogResult;

  /** Whether a charged attempt must be returned to the user. */
  readonly refund: boolean;

  /** The error to throw to the caller, already mapped to a domain exception when needed. */
  readonly error: unknown;
}

/**
 * Decides, for every failure of one extraction, the log result, whether the charged attempt
 * is returned and which error the caller sees. The rules:
 * - a client disconnect: no refund, the text may already be with the provider;
 * - a model failure or our time limit: refund, and 503;
 * - a bad page, no vacancy, or a refused limit: no refund (the attempt stays spent);
 * - an unexpected error: refund, and the original error is kept.
 */
@Injectable()
export class VacancyExtractionFailurePolicy {
  /**
   * @param error - What was thrown.
   * @param clientSignal - The client's signal. When it is aborted, whatever was thrown is
   * replaced by the client's abort reason, so only that reason reaches the exception filter.
   */
  decide(error: unknown, clientSignal: AbortSignal): ExtractionFailureDecision {
    if (clientSignal.aborted) {
      return {
        result: ExtractionLogResult.CANCELLED,
        refund: false,
        error: clientSignal.reason,
      };
    }
    if (error instanceof VacancyExtractionError) {
      return this.unavailable(ExtractionLogResult.MODEL_FAILED, error);
    }
    if (error instanceof ExtractionTimeoutError) {
      return this.unavailable(ExtractionLogResult.TIMEOUT, error);
    }
    if (error instanceof VacancyPageUnavailableException) {
      return this.keep(ExtractionLogResult.PAGE_UNAVAILABLE, error);
    }
    if (error instanceof VacancyNotRecognizedException) {
      return this.keep(ExtractionLogResult.NOT_RECOGNISED, error);
    }
    if (error instanceof ExtractionAlreadyRunningException) {
      return this.keep(ExtractionLogResult.ALREADY_RUNNING, error);
    }
    if (
      error instanceof RateLimitedException ||
      error instanceof ExtractionUnavailableTodayException
    ) {
      return this.keep(ExtractionLogResult.LIMIT, error);
    }
    if (
      error instanceof DependencyUnavailableException ||
      error instanceof ExtractionBusyException
    ) {
      return this.keep(ExtractionLogResult.UNAVAILABLE, error);
    }
    return this.keep(ExtractionLogResult.UNAVAILABLE, error, true);
  }

  /** A failure the client sees as 503, whose charged attempt is refunded; the original error stays the cause. */
  private unavailable(
    result: ExtractionLogResult,
    cause: unknown,
  ): ExtractionFailureDecision {
    return {
      result,
      refund: true,
      error: new DependencyUnavailableException(undefined, { cause }),
    };
  }

  /** A failure that keeps its own error. */
  private keep(
    result: ExtractionLogResult,
    error: unknown,
    refund = false,
  ): ExtractionFailureDecision {
    return { result, refund, error };
  }
}
