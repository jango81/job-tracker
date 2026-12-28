import { Inject, Injectable } from '@nestjs/common';
import robotsParser from 'robots-parser';
import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { PageLoadError } from './exceptions/page-load.error.js';
import { GuardedHttpClient } from './guarded-http-client.js';
import type { PageLoaderOptions } from './interfaces/page-loader-options.interface.js';
import type { RobotsRules } from './interfaces/robots-rules.interface.js';
import {
  PAGE_LOADER_OPTIONS,
  PAGE_LOADER_PRODUCT_TOKEN,
} from './page.constants.js';
import { RobotsSession } from './robots-session.js';
import { RobotsTxtReducer } from './robots-txt.reducer.js';

const TOO_MANY_REQUESTS = 429;

/**
 * Failures of the host, not of its `robots.txt`. They keep their reason, because the page
 * would fail in the same way and an internal address must be visible in the log.
 */
const HOST_FAILURES: ReadonlySet<PageFailureReason> = new Set([
  PageFailureReason.FORBIDDEN_ADDRESS,
  PageFailureReason.DNS_FAILURE,
  PageFailureReason.CONNECTION_FAILURE,
  PageFailureReason.TLS_FAILURE,
]);

/** Rules of a site without `robots.txt`. */
const ALLOW_ALL: RobotsRules = { isAllowed: () => true };

/** Decides by `robots.txt` (RFC 9309) whether a site lets the loader read a page. */
@Injectable()
export class RobotsPolicy {
  constructor(
    private readonly client: GuardedHttpClient,
    private readonly reducer: RobotsTxtReducer,
    @Inject(PAGE_LOADER_OPTIONS)
    private readonly options: PageLoaderOptions,
  ) {}

  /**
   * Starts the checks of one page read.
   *
   * @param signal - Signal of the read; it also stops loading `robots.txt`.
   * @returns A session to ask before every request of the read.
   */
  startRead(signal: AbortSignal): RobotsSession {
    return new RobotsSession((origin) => this.loadRules(origin, signal));
  }

  private async loadRules(
    origin: string,
    signal: AbortSignal,
  ): Promise<RobotsRules> {
    const url = `${origin}/robots.txt`;
    let body: Buffer;
    try {
      // No `beforeRequest` here: robots.txt itself needs no permission. It follows at most
      // 3 redirects like any page, not the 5 of RFC 9309: on purpose, it errs towards refusing.
      ({ body } = await this.client.get({
        url,
        accept: 'text/plain',
        maxBodyBytes: this.options.maxRobotsBytes,
        signal,
      }));
    } catch (error) {
      signal.throwIfAborted();
      return this.handleFailure(error);
    }
    return this.parse(url, new TextDecoder().decode(body));
  }

  /** A site that answers "no such file" allows everything; any other failure forbids. */
  private handleFailure(error: unknown): RobotsRules {
    if (!(error instanceof PageLoadError)) {
      throw error;
    }
    const { reason, status = 0 } = error;
    if (status >= 400 && status < 500 && status !== TOO_MANY_REQUESTS) {
      return ALLOW_ALL;
    }
    throw HOST_FAILURES.has(reason)
      ? error
      : new PageLoadError(PageFailureReason.ROBOTS_UNAVAILABLE, error.status);
  }

  private parse(robotsUrl: string, robotsTxt: string): RobotsRules {
    const robots = robotsParser(robotsUrl, this.reducer.reduce(robotsTxt));
    return {
      // `undefined` means that the rules do not cover the URL: not a permission.
      isAllowed: (url) =>
        robots.isAllowed(url.href, PAGE_LOADER_PRODUCT_TOKEN) === true,
    };
  }
}
