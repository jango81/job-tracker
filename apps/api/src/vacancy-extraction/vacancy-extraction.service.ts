import { Injectable } from '@nestjs/common';
import { LlmClient } from '../llm/llm-client.js';
import { ExtractionAvailabilityStatus } from './enums/extraction-availability-status.enum.js';
import { ExtractionLanguage } from './enums/extraction-language.enum.js';
import { ExtractionLogResult } from './enums/extraction-log-result.enum.js';
import { ExtractionDeadline } from './extraction-deadline.js';
import { ExtractionQuotaService } from './extraction-quota.service.js';
import { VacancyExtractionError } from './exceptions/vacancy-extraction.error.js';
import { VacancyExtractionFailurePolicy } from './vacancy-extraction-failure-policy.js';
import { VacancyExtractionLogger } from './vacancy-extraction-logger.js';
import { VacancyExtractionPipeline } from './vacancy-extraction-pipeline.js';
import { VacancyExtractionRecord } from './vacancy-extraction-record.js';
import type { ExtractVacancyDto } from './dto/extract-vacancy.dto.js';
import type { VacancyExtractionAvailability } from './interfaces/vacancy-extraction-availability.interface.js';
import type { VacancyExtractionOutcome } from './interfaces/vacancy-extraction-outcome.interface.js';

/**
 * Vacancy extraction for the authenticated user: availability, and one extraction under the
 * total time limit. It runs the pipeline, gives the outcome to the failure policy, returns a
 * charged attempt when the policy says so, and writes the one log line of the request.
 */
@Injectable()
export class VacancyExtractionService {
  /**
   * @param llm - Tells whether the model is configured and which model it is.
   * @param quota - Daily attempts of the user and the application.
   * @param pipeline - The steps of one extraction.
   * @param deadline - The total time limit of one extraction.
   * @param failures - Decides the result, the refund and the error of a failure.
   * @param logs - Writes the log line of the request.
   */
  constructor(
    private readonly llm: LlmClient,
    private readonly quota: ExtractionQuotaService,
    private readonly pipeline: VacancyExtractionPipeline,
    private readonly deadline: ExtractionDeadline,
    private readonly failures: VacancyExtractionFailurePolicy,
    private readonly logs: VacancyExtractionLogger,
  ) {}

  /**
   * Tells whether vacancy extraction can be used. It reads the quota only when the model is
   * configured, and changes nothing.
   *
   * @param userId - The authenticated user.
   * @returns The status and the user's quota (`null` when disabled).
   * @throws DependencyUnavailableException when Redis cannot be read.
   */
  async availability(userId: string): Promise<VacancyExtractionAvailability> {
    if (!this.llm.isConfigured) {
      return { status: ExtractionAvailabilityStatus.DISABLED, quota: null };
    }
    const { quota, applicationLimitReached } =
      await this.quota.getAvailability(userId);
    return {
      status: applicationLimitReached
        ? ExtractionAvailabilityStatus.UNAVAILABLE_TODAY
        : ExtractionAvailabilityStatus.AVAILABLE,
      quota,
    };
  }

  /**
   * Reads a vacancy from the link. Saves nothing. The whole operation, including the wait for
   * a page-read slot, has one time limit. A client disconnect stops the work and returns no
   * attempt once it was charged.
   *
   * @param userId - The authenticated user.
   * @param dto - The validated link and optional language.
   * @param clientSignal - Aborts when the client disconnects.
   * @returns The draft and the quota after the attempt.
   * @throws The client's abort reason, unchanged, when the client disconnects.
   * @throws Domain exceptions for every refusal and failure (see the failure policy).
   */
  async extract(
    userId: string,
    dto: ExtractVacancyDto,
    clientSignal: AbortSignal,
  ): Promise<VacancyExtractionOutcome> {
    const record = new VacancyExtractionRecord(dto.url, this.llm.model);
    const language = dto.language ?? ExtractionLanguage.ENGLISH;
    const startedAt = Date.now();
    try {
      const outcome = await this.deadline.run(clientSignal, (signal) =>
        this.pipeline.run(userId, dto.url, language, signal, record),
      );
      record.setResult(ExtractionLogResult.SUCCESS);
      return outcome;
    } catch (error: unknown) {
      throw await this.fail(error, clientSignal, record);
    } finally {
      this.logs.write(userId, record, Date.now() - startedAt);
    }
  }

  /**
   * Records the outcome of a failed request, returns the attempt when the policy says so and
   * gives back the error to throw.
   *
   * @returns The error the caller must throw.
   */
  private async fail(
    error: unknown,
    clientSignal: AbortSignal,
    record: VacancyExtractionRecord,
  ): Promise<unknown> {
    if (error instanceof VacancyExtractionError) {
      record.setModelSpend(error.usage, error.attempts);
      record.setModelFailure({
        reason: error.llmError?.reason ?? error.reason,
        status: error.llmError?.status ?? null,
        networkCode: error.llmError?.code ?? null,
      });
    }
    const decision = this.failures.decide(error, clientSignal);
    record.setResult(decision.result);
    if (decision.refund && record.receipt !== null) {
      await this.quota.refund(record.receipt);
    }
    return decision.error;
  }
}
