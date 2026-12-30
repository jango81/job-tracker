import { Injectable } from '@nestjs/common';
import { DependencyUnavailableException } from '@/exceptions/generic/dependency-unavailable.exception.js';
import { RateLimitedException } from '@/exceptions/generic/rate-limited.exception.js';
import { LlmClient } from '@/llm/llm-client.js';
import { ExtractionQuotaChargeOutcome } from './quota/enums/extraction-quota-charge-outcome.enum.js';
import type { ExtractionLanguage } from './enums/extraction-language.enum.js';
import { ExtractionUnavailableTodayException } from './exceptions/extraction-unavailable-today.exception.js';
import { VacancyNotRecognizedException } from './exceptions/vacancy-not-recognized.exception.js';
import { ExtractionQuotaService } from './quota/extraction-quota.service.js';
import { ExtractionQuotaWindow } from './quota/extraction-quota-window.js';
import { PageReadLimiter } from './page-read-limiter.js';
import type { ExtractionQuotaCharged } from './quota/interfaces/extraction-quota-charge-result.type.js';
import type { VacancyExtractionOutcome } from './interfaces/vacancy-extraction-outcome.interface.js';
import type { VacancyPage } from './interfaces/vacancy-page.interface.js';
import { VacancyExtractor } from './vacancy-extractor.js';
import { VacancyExtractionRecord } from './vacancy-extraction-record.js';
import { VacancyLogoFinder } from './vacancy-logo-finder.js';
import { VacancyPageReader } from './page/vacancy-page-reader.js';

/** Shown in the problem detail when the user has no attempts left today. */
const USER_LIMIT_DETAIL =
  'You have used all vacancy extraction attempts for today.';

/**
 * The steps of one extraction, in order: model configured, attempts left, page read,
 * enough content, attempt charged, model call and draft check. The company logo is loaded
 * in parallel with the model call, and it is stored as a draft after the draft is known.
 * The logo never fails the run and never changes the quota. The load is aborted when no
 * draft comes out, and nothing is stored once the caller gave up. The pipeline owns no
 * timing and no refunds, except for a charge that completes after the caller gave up: that
 * attempt is returned here, because the caller may already have stopped. Every step that
 * can refuse throws a domain exception or the error of the collaborator, unchanged.
 */
@Injectable()
export class VacancyExtractionPipeline {
  /**
   * @param llm - Tells whether the model is configured.
   * @param reader - Reads the page behind the link.
   * @param limiter - Limits the page reads that run at the same time.
   * @param extractor - Checks the content and asks the model.
   * @param quota - Daily attempts of the user and the application.
   * @param window - Turns the reset time of the quota into seconds for `Retry-After`.
   * @param logos - Finds the company logo of the page and stores it as a draft.
   */
  constructor(
    private readonly llm: LlmClient,
    private readonly reader: VacancyPageReader,
    private readonly limiter: PageReadLimiter,
    private readonly extractor: VacancyExtractor,
    private readonly quota: ExtractionQuotaService,
    private readonly window: ExtractionQuotaWindow,
    private readonly logos: VacancyLogoFinder,
  ) {}

  /**
   * Runs the steps of one extraction. The attempt is charged right before the model is
   * called, and is recorded on `record` so that a failure can return it.
   *
   * @param userId - Owner of the attempt.
   * @param url - The link the user gave.
   * @param language - Language of `notes`.
   * @param signal - Cancels every call and is the caller's deadline.
   * @param record - Collects what happened for the log; it also receives the model progress.
   * @returns The draft, the user's quota after the charge and the logo, or `null` when there is none.
   * @throws DependencyUnavailableException when the model is not configured or the storage fails.
   * @throws RateLimitedException when the user has no attempts left.
   * @throws ExtractionUnavailableTodayException when the application's attempts are used up.
   * @throws VacancyPageUnavailableException when the page cannot be read.
   * @throws VacancyNotRecognizedException when there is no single vacancy with a company or a role.
   */
  async run(
    userId: string,
    url: string,
    language: ExtractionLanguage,
    signal: AbortSignal,
    record: VacancyExtractionRecord,
  ): Promise<VacancyExtractionOutcome> {
    if (!this.llm.isConfigured) {
      throw new DependencyUnavailableException();
    }
    await this.assertAttemptsLeft(userId);
    signal.throwIfAborted();
    const page = await this.readPage(url, signal, record);
    if (!this.extractor.hasEnoughContent(page)) {
      throw new VacancyNotRecognizedException();
    }
    signal.throwIfAborted();
    const charged = await this.charge(userId, record);
    if (signal.aborted) {
      // The caller gave up while the charge was in flight, so the text never reaches the
      // model: give the attempt back here, because the service may already have stopped.
      record.setRefunded(await this.quota.refund(charged.receipt));
      signal.throwIfAborted();
    }
    const logoAbort = new AbortController();
    const logoLoad = this.logos.load(
      page.jobPosting,
      AbortSignal.any([signal, logoAbort.signal]),
    );
    try {
      const draft = await this.extractor.extract(
        page,
        language,
        signal,
        record,
      );
      if (draft === null) {
        throw new VacancyNotRecognizedException();
      }
      const load = await logoLoad;
      signal.throwIfAborted();
      const { result, logo } = await this.logos.stage(
        userId,
        page.jobPosting,
        draft.company,
        load,
      );
      record.setLogoResult(result);
      return { draft, quota: charged.quota, logo };
    } finally {
      // Stops a load that is still running when no draft came out.
      logoAbort.abort();
    }
  }

  /**
   * Refuses early when the user or the application has no attempts left. The check is
   * repeated by `charge`, which is the one that counts. The wait for the user's reset is
   * taken from the reset time of the quota that was just read, so it stays correct when
   * midnight passes between the read and the answer.
   */
  private async assertAttemptsLeft(userId: string): Promise<void> {
    const availability = await this.quota.getAvailability(userId);
    if (availability.quota.remaining === 0) {
      throw new RateLimitedException(
        this.window.secondsUntil(availability.quota.resetsAt),
        USER_LIMIT_DETAIL,
      );
    }
    if (availability.applicationLimitReached) {
      throw new ExtractionUnavailableTodayException();
    }
  }

  /**
   * Reads the page under the page-read limit. The reader throws the domain exception itself
   * when the page cannot be read.
   */
  private async readPage(
    url: string,
    signal: AbortSignal,
    record: VacancyExtractionRecord,
  ): Promise<VacancyPage> {
    const page = await this.limiter.run(signal, (readSignal) =>
      this.reader.read(url, readSignal),
    );
    record.setJobPostingFound(page.jobPosting !== null);
    return page;
  }

  /**
   * Charges one attempt, or throws the reason of the refusal. Stores the receipt on the
   * record when the attempt was charged.
   */
  private async charge(
    userId: string,
    record: VacancyExtractionRecord,
  ): Promise<ExtractionQuotaCharged> {
    const charge = await this.quota.charge(userId);
    if (charge.outcome === ExtractionQuotaChargeOutcome.USER_LIMIT_REACHED) {
      throw new RateLimitedException(
        charge.retryAfterSeconds,
        USER_LIMIT_DETAIL,
      );
    }
    if (
      charge.outcome === ExtractionQuotaChargeOutcome.APPLICATION_LIMIT_REACHED
    ) {
      throw new ExtractionUnavailableTodayException();
    }
    record.attachReceipt(charge.receipt);
    return charge;
  }
}
