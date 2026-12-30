import { Injectable, Logger } from '@nestjs/common';
import { DeadlineRunner } from '@/common/cancellation/deadline-runner.js';
import { LogoClaims } from '@/logos/logo-claims.js';
import { LogoStorageError } from '@/logos/logo-storage.error.js';
import { LogoStorage } from '@/logos/logo-storage.js';
import { LogoLogResult } from '../enums/logo-log-result.enum.js';
import { ExtractionBusyException } from '../exceptions/extraction-busy.exception.js';
import { LogoTimeoutError } from '../exceptions/logo-timeout.error.js';
import type { VacancyLogoOutcome } from '../interfaces/vacancy-logo-outcome.interface.js';
import type { VacancyPage } from '../interfaces/vacancy-page.interface.js';
import { PageReadLimiter } from '../page-read-limiter.js';
import { VACANCY_EXTRACTION_LIMITS } from '../vacancy-extraction.constants.js';
import { LogoCandidateFinder } from './logo-candidate.finder.js';
import { LogoImageLoader } from './logo-image-loader.js';

/**
 * The logo step of one extraction: finds the company logo on the page, downloads it, stores
 * it and claims it for the user, all under one time limit. A logo is optional, so no problem
 * here ever reaches the caller as an error.
 */
@Injectable()
export class VacancyLogoService {
  private readonly logger = new Logger(VacancyLogoService.name);

  /**
   * @param storage - Stores the image; when it is off, nothing is downloaded.
   * @param finder - Picks the addresses that may hold the logo.
   * @param loader - Downloads and checks an image.
   * @param claims - Remembers that the user may attach the stored logo.
   * @param limiter - The page-read slots, shared by image downloads.
   * @param deadline - The time limit of the whole step.
   */
  constructor(
    private readonly storage: LogoStorage,
    private readonly finder: LogoCandidateFinder,
    private readonly loader: LogoImageLoader,
    private readonly claims: LogoClaims,
    private readonly limiter: PageReadLimiter,
    private readonly deadline: DeadlineRunner,
  ) {}

  /**
   * Never throws or rejects. A failure caused by an error is written as one warning.
   *
   * @param userId - The user who gets the claim on the logo.
   * @param page - The untrusted page of the vacancy.
   * @param companyName - Company of the draft, or `null`.
   * @param clientSignal - Aborts when the client disconnects; the step then stops.
   * @returns The key of the stored and claimed logo, or `null`, and what happened.
   */
  async attach(
    userId: string,
    page: VacancyPage,
    companyName: string | null,
    clientSignal: AbortSignal,
  ): Promise<VacancyLogoOutcome> {
    try {
      if (!this.storage.isConfigured()) {
        return { key: null, result: LogoLogResult.OFF };
      }
      return await this.deadline.run(
        clientSignal,
        VACANCY_EXTRACTION_LIMITS.logoTimeoutMs,
        () => new LogoTimeoutError(),
        (signal) => this.findAndStore(userId, page, companyName, signal),
      );
    } catch (error: unknown) {
      this.warn(userId, error, clientSignal);
      return { key: null, result: LogoLogResult.FAILED };
    }
  }

  private async findAndStore(
    userId: string,
    page: VacancyPage,
    companyName: string | null,
    signal: AbortSignal,
  ): Promise<VacancyLogoOutcome> {
    const urls = this.finder.find(page, companyName);
    if (urls.length === 0) {
      return { key: null, result: LogoLogResult.NONE };
    }
    // Only the download takes a page-read slot.
    const image = await this.limiter.run(signal, (loadSignal) =>
      this.loader.loadFirst(urls, loadSignal),
    );
    if (image === undefined) {
      return { key: null, result: LogoLogResult.REFUSED };
    }
    signal.throwIfAborted();
    const key = await this.storage.store(image, signal);
    // Abandoned work must not write a claim after the time limit.
    signal.throwIfAborted();
    return (await this.claims.add(userId, key))
      ? { key, result: LogoLogResult.STORED }
      : { key: null, result: LogoLogResult.FAILED };
  }

  /** Only safe fields: a message or stack may hold an address, a key or a company name. */
  private warn(
    userId: string,
    error: unknown,
    clientSignal: AbortSignal,
  ): void {
    try {
      this.logger.warn({
        msg: 'logo not stored',
        userId,
        ...this.describe(error, clientSignal),
      });
    } catch {
      // Intentionally ignored: a failing logger must not change the outcome.
    }
  }

  private describe(
    error: unknown,
    clientSignal: AbortSignal,
  ): { reason: string; status?: number; code?: string } {
    if (clientSignal.aborted && error === clientSignal.reason) {
      return { reason: 'client disconnected' };
    }
    if (error instanceof LogoTimeoutError) {
      return { reason: 'timeout' };
    }
    if (error instanceof ExtractionBusyException) {
      return { reason: 'busy' };
    }
    if (error instanceof LogoStorageError) {
      const { reason, status, code } = error;
      return { reason, status, code };
    }
    return {
      reason: error instanceof Error ? error.constructor.name : typeof error,
    };
  }
}
