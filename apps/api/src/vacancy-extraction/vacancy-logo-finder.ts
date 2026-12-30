import { Injectable } from '@nestjs/common';
import { DeadlineRunner } from '@/common/cancellation/deadline-runner.js';
import { CompanyNameMatcher } from '@/common/utils/company-name-matcher.js';
import { TimeoutRunner } from '@/common/utils/timeout-runner.js';
import { LogoDraftStore } from '@/company-logos/logo-draft.store.js';
import { LogoImageNormalizer } from '@/company-logos/logo-image.normalizer.js';
import { LogoStorage } from '@/company-logos/logo-storage.js';
import { LogoResult } from './enums/logo-result.enum.js';
import type { JobPosting } from './interfaces/job-posting.interface.js';
import type { LogoLoad } from './interfaces/logo-load.interface.js';
import type { StagedLogo } from './interfaces/staged-logo.interface.js';
import { CompanyLogoLoader } from './page/company-logo-loader.js';
import { VACANCY_EXTRACTION_LIMITS } from './vacancy-extraction.constants.js';

/** Abort reason of the logo load when its time limit passes first. Never shown to a client. */
const LOGO_LOAD_TIMEOUT_MESSAGE = 'company logo load timed out';

/**
 * Finds the company logo of a vacancy page and keeps it as a draft in Redis. The logo is a
 * side result: neither method ever rejects, so a logo problem never fails an extraction, changes
 * the quota or causes a refund. `load` runs while the model answers; `stage` runs once the draft
 * is known, because only then is the company name of the draft final.
 */
@Injectable()
export class VacancyLogoFinder {
  /**
   * @param storage - Tells whether logos are on. Nothing is requested when they are off.
   * @param loader - Downloads the logo link through the guarded client.
   * @param normalizer - Turns the downloaded file into a small WebP.
   * @param matcher - Checks that the logo belongs to the company of the draft.
   * @param drafts - Keeps the WebP in Redis until the save.
   * @param deadline - The time limit of the download and the conversion.
   * @param timeouts - The time limit of the Redis write.
   */
  constructor(
    private readonly storage: LogoStorage,
    private readonly loader: CompanyLogoLoader,
    private readonly normalizer: LogoImageNormalizer,
    private readonly matcher: CompanyNameMatcher,
    private readonly drafts: LogoDraftStore,
    private readonly deadline: DeadlineRunner,
    private readonly timeouts: TimeoutRunner,
  ) {}

  /**
   * Downloads and converts the logo of a posting, within the logo time limit. The caller aborts
   * `signal` when the logo is no longer needed.
   *
   * @param posting - The posting of the page, or `null` when it declares none.
   * @param signal - Stops the download and the conversion.
   * @returns The WebP bytes, or the reason why there are none. Never rejects.
   */
  async load(
    posting: JobPosting | null,
    signal: AbortSignal,
  ): Promise<LogoLoad> {
    try {
      if (!this.storage.isConfigured) {
        return { image: null, failure: LogoResult.OFF };
      }
      const link = posting?.logoLink ?? null;
      if (link === null) {
        return { image: null, failure: LogoResult.NONE };
      }
      return await this.deadline.run(
        signal,
        VACANCY_EXTRACTION_LIMITS.logoLoadTimeoutMs,
        () => new Error(LOGO_LOAD_TIMEOUT_MESSAGE),
        (loadSignal) => this.fetchImage(link, loadSignal),
      );
    } catch {
      return { image: null, failure: LogoResult.NOT_LOADED };
    }
  }

  /**
   * Stores a loaded logo as a draft of the user, when it belongs to the company of the draft.
   *
   * @param userId - Owner of the draft.
   * @param posting - The posting of the page, which names the logo's company.
   * @param company - The final company of the draft, or `null`.
   * @param load - The result of `load`.
   * @returns The log result and, when ready, the draft id and the image. Never rejects.
   */
  async stage(
    userId: string,
    posting: JobPosting | null,
    company: string | null,
    load: LogoLoad,
  ): Promise<StagedLogo> {
    if (load.image === null) {
      return { result: load.failure, logo: null };
    }
    if (!this.matcher.matches(posting?.companyName ?? '', company ?? '')) {
      return { result: LogoResult.NAME_MISMATCH, logo: null };
    }
    try {
      const draftId = await this.timeouts.run(
        this.drafts.stage(userId, load.image),
        VACANCY_EXTRACTION_LIMITS.logoStageTimeoutMs,
      );
      return {
        result: LogoResult.READY,
        logo: { draftId, dataUrl: this.toDataUrl(load.image) },
      };
    } catch {
      return { result: LogoResult.NOT_STAGED, logo: null };
    }
  }

  /**
   * Downloads one logo link and converts it.
   *
   * @param link - Absolute logo link of the posting; it is untrusted.
   * @param signal - Stops the download.
   * @returns The WebP bytes, or the failure of the step that refused the file.
   */
  private async fetchImage(
    link: string,
    signal: AbortSignal,
  ): Promise<LogoLoad> {
    const bytes = await this.loader.load(link, signal);
    if (bytes === null) {
      return { image: null, failure: LogoResult.NOT_LOADED };
    }
    const image = await this.normalizer.normalize(bytes);
    return image === null
      ? { image: null, failure: LogoResult.BAD_IMAGE }
      : { image };
  }

  /** @returns The image as a `data:image/webp;base64,` URL. */
  private toDataUrl(image: Buffer): string {
    return `data:image/webp;base64,${image.toString('base64')}`;
  }
}
