import { Injectable } from '@nestjs/common';
import { DeadlineRunner } from '@/common/cancellation/deadline-runner.js';
import { LlmClient } from '@/llm/llm-client.js';
import { ExtractionAvailabilityStatus } from './enums/extraction-availability-status.enum.js';
import { ExtractionLanguage } from './enums/extraction-language.enum.js';
import { ExtractionLogResult } from './enums/extraction-log-result.enum.js';
import { ExtractionQuotaService } from './extraction-quota.service.js';
import { ExtractionTimeoutError } from './exceptions/extraction-timeout.error.js';
import { VacancyExtractionError } from './exceptions/vacancy-extraction.error.js';
import { VACANCY_EXTRACTION_LIMITS } from './vacancy-extraction.constants.js';
import { VacancyExtractionFailurePolicy } from './vacancy-extraction-failure-policy.js';
import { VacancyExtractionLogger } from './vacancy-extraction-logger.js';
import { VacancyExtractionPipeline } from './vacancy-extraction-pipeline.js';
import { VacancyExtractionRecord } from './vacancy-extraction-record.js';
import { ExtractionAlreadyRunningException } from './exceptions/extraction-already-running.exception.js';
import { UserExtractionSlots } from './user-extraction-slots.js';
import type { ExtractVacancyDto } from './dto/extract-vacancy.dto.js';
import type { UserExtractionSlot } from './interfaces/user-extraction-slot.interface.js';
import type { VacancyExtractionAvailability } from './interfaces/vacancy-extraction-availability.interface.js';
import type { VacancyExtractionOutcome } from './interfaces/vacancy-extraction-outcome.interface.js';

/**
 * Vacancy extraction for the authenticated user: availability, and one extraction under the
 * total time limit, one at a time per user. It runs the pipeline, gives the outcome to the
 * failure policy, returns a charged attempt when the policy says so, and writes the one log
 * line of the request.
 */
@Injectable()
export class VacancyExtractionService {
  /**
   * @param llm - Tells whether the model is configured and which model it is.
   * @param quota - Daily attempts of the user and the application.
   * @param pipeline - The steps of one extraction.
   * @param deadline - The total time limit of one extraction.
   * @param slots - One running extraction per user.
   * @param failures - Decides the result, the refund and the error of a failure.
   * @param logs - Writes the log line of the request.
   */
  constructor(
    private readonly llm: LlmClient,
    private readonly quota: ExtractionQuotaService,
    private readonly pipeline: VacancyExtractionPipeline,
    private readonly deadline: DeadlineRunner,
    private readonly slots: UserExtractionSlots,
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
   * a page-read slot, has one time limit. A user has one extraction at a time: a second one is
   * refused before any page is read. A client disconnect stops the work and returns no attempt
   * once it was charged.
   *
   * @param userId - The authenticated user.
   * @param dto - The validated link and optional language.
   * @param clientSignal - Aborts when the client disconnects.
   * @returns The draft and the quota after the attempt.
   * @throws ExtractionAlreadyRunningException when the user already has an extraction running or queued.
   * @throws The client's abort reason, unchanged, when the client disconnects.
   * @throws Domain exceptions for every other refusal and failure (see the failure policy).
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
      const slot = this.slots.acquire(userId);
      if (slot === null) {
        throw new ExtractionAlreadyRunningException();
      }
      const outcome = await this.runWithSlot(
        slot,
        userId,
        dto.url,
        language,
        clientSignal,
        record,
      );
      record.setResult(ExtractionLogResult.SUCCESS);
      record.setNotesShortened(outcome.draft.notesShortened);
      return outcome;
    } catch (error: unknown) {
      throw await this.fail(error, clientSignal, record);
    } finally {
      this.logs.write(userId, record, Date.now() - startedAt);
    }
  }

  /**
   * Runs the pipeline under the deadline and frees the user's slot as soon as the deadline
   * settles. A retry after an abort therefore does not wait for the abandoned work.
   */
  private async runWithSlot(
    slot: UserExtractionSlot,
    userId: string,
    url: string,
    language: ExtractionLanguage,
    clientSignal: AbortSignal,
    record: VacancyExtractionRecord,
  ): Promise<VacancyExtractionOutcome> {
    try {
      return await this.deadline.run(
        clientSignal,
        VACANCY_EXTRACTION_LIMITS.totalTimeoutMs,
        () => new ExtractionTimeoutError(),
        (signal) => this.pipeline.run(userId, url, language, signal, record),
      );
    } finally {
      slot.release();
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
      record.setModelFailure({
        reason: error.llmError?.reason ?? error.reason,
        status: error.llmError?.status ?? null,
        networkCode: error.llmError?.code ?? null,
      });
    }
    const decision = this.failures.decide(error, clientSignal);
    record.setResult(decision.result);
    if (decision.refund && record.receipt !== null) {
      record.setRefunded(await this.quota.refund(record.receipt));
    }
    return decision.error;
  }
}
