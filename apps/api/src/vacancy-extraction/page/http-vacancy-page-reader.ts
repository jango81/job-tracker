import { Inject, Injectable, Logger } from '@nestjs/common';
import { DeadlineRunner } from '@/common/cancellation/deadline-runner.js';
import { VacancyPageUnavailableException } from '../exceptions/vacancy-page-unavailable.exception.js';
import type { VacancyPage } from '../interfaces/vacancy-page.interface.js';
import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { PageLoadError } from './exceptions/page-load.error.js';
import { GuardedHttpClient } from './guarded-http-client.js';
import type { GuardedResponse } from './interfaces/guarded-response.interface.js';
import type { PageLoaderOptions } from './interfaces/page-loader-options.interface.js';
import { PAGE_LOADER_OPTIONS } from './page.constants.js';
import { RobotsPolicy } from './robots-policy.js';
import { VacancyPageParser } from './vacancy-page-parser.js';
import { VacancyPageReader } from './vacancy-page-reader.js';

const HTML_CONTENT_TYPES: readonly string[] = [
  'text/html',
  'application/xhtml+xml',
];

/**
 * Reads vacancy pages over HTTP: public addresses only, as `robots.txt` allows, within
 * one time limit for the whole read.
 */
@Injectable()
export class HttpVacancyPageReader extends VacancyPageReader {
  private readonly logger = new Logger(HttpVacancyPageReader.name);

  constructor(
    private readonly client: GuardedHttpClient,
    private readonly robots: RobotsPolicy,
    private readonly deadline: DeadlineRunner,
    @Inject(PAGE_LOADER_OPTIONS)
    private readonly options: PageLoaderOptions,
    private readonly parser: VacancyPageParser,
  ) {
    super();
  }

  /** {@inheritDoc VacancyPageReader.read} */
  async read(url: string, signal: AbortSignal): Promise<VacancyPage> {
    try {
      const response = await this.deadline.run(
        signal,
        this.options.deadlineMs,
        () => new PageLoadError(PageFailureReason.TIMEOUT),
        (readSignal) => this.load(url, readSignal),
      );
      const page = this.parser.parse(
        response.body,
        response.contentType,
        response.url,
      );
      signal.throwIfAborted();
      return page;
    } catch (error) {
      signal.throwIfAborted();
      if (!(error instanceof PageLoadError)) {
        throw error;
      }
      this.logFailure(url, error);
      // Without `cause`: the reason must not leave this class.
      throw new VacancyPageUnavailableException();
    }
  }

  private async load(
    url: string,
    signal: AbortSignal,
  ): Promise<GuardedResponse> {
    const robots = this.robots.startRead(signal);
    return await this.client.get({
      url,
      accept: HTML_CONTENT_TYPES.join(','),
      allowedContentTypes: HTML_CONTENT_TYPES,
      signal,
      beforeRequest: (hop) => robots.assertAllowed(hop),
    });
  }

  /**
   * Logs the host of the link the user gave, also when a redirect target failed. The rest
   * of the URL may hold credentials or personal data and is never logged.
   */
  private logFailure(url: string, { reason, status }: PageLoadError): void {
    const entry = {
      msg: 'vacancy page not read',
      host: URL.parse(url)?.host || null,
      reason,
      status,
    };
    // A link to an internal address may be an attack; the rest is routine.
    if (reason === PageFailureReason.FORBIDDEN_ADDRESS) {
      this.logger.warn(entry);
    } else {
      this.logger.log(entry);
    }
  }
}
