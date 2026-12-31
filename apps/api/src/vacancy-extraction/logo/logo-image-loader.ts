import { Injectable, Logger } from '@nestjs/common';
import { PageFailureReason } from '../page/enums/page-failure-reason.enum.js';
import { PageLoadError } from '../page/exceptions/page-load.error.js';
import { GuardedHttpClient } from '../page/guarded-http-client.js';
import { RobotsPolicy } from '../page/robots-policy.js';
import type { RobotsSession } from '../page/robots-session.js';
import { ImageInspector } from './image-inspector.js';
import type { LogoImage } from '@/logos/interfaces/logo-image.interface.js';
import {
  LOGO_ACCEPT,
  LOGO_DECLARED_TYPES,
  LOGO_DOWNLOAD_LIMITS,
} from './logo.constants.js';

/** Downloads a logo: public addresses only, as `robots.txt` allows, small files only. */
@Injectable()
export class LogoImageLoader {
  private readonly logger = new Logger(LogoImageLoader.name);

  constructor(
    private readonly client: GuardedHttpClient,
    private readonly robots: RobotsPolicy,
    private readonly inspector: ImageInspector,
  ) {}

  /**
   * Tries the URLs one at a time, in order, and only the first 3 of them. Invalid and
   * duplicate URLs count as tries, so the caller must filter them out. It has no time
   * limit of its own: the caller must bound it with the signal.
   *
   * @param urls - Untrusted image URLs, best first.
   * @param signal - Stops the downloads.
   * @returns The first image that passes the checks, or `undefined` when none does.
   * @throws The abort reason of the signal, unchanged, when it is aborted.
   * @throws Any failure other than `PageLoadError`, unchanged.
   */
  async loadFirst(
    urls: readonly string[],
    signal: AbortSignal,
  ): Promise<LogoImage | undefined> {
    signal.throwIfAborted();
    // One session, so `robots.txt` of a site is loaded once for all tries.
    const robots = this.robots.startRead(signal);
    for (const url of urls.slice(0, LOGO_DOWNLOAD_LIMITS.maxAttempts)) {
      signal.throwIfAborted();
      const image = await this.load(url, robots, signal);
      if (image !== undefined) {
        return image;
      }
    }
    return undefined;
  }

  private async load(
    url: string,
    robots: RobotsSession,
    signal: AbortSignal,
  ): Promise<LogoImage | undefined> {
    try {
      const { body } = await this.client.get({
        url,
        accept: LOGO_ACCEPT,
        allowedContentTypes: LOGO_DECLARED_TYPES,
        maxBodyBytes: LOGO_DOWNLOAD_LIMITS.maxBodyBytes,
        signal,
        beforeRequest: (hop) => robots.assertAllowed(hop),
      });
      const image = this.inspector.inspect(body);
      return image && { bytes: body.subarray(0, image.end), type: image.type };
    } catch (error) {
      signal.throwIfAborted();
      if (!(error instanceof PageLoadError)) {
        throw error;
      }
      // A link to an internal address may be an attack. Only the host: the rest of the URL
      // may hold personal data.
      if (error.reason === PageFailureReason.FORBIDDEN_ADDRESS) {
        this.logger.warn({
          msg: 'logo not loaded',
          host: URL.parse(url)?.host || null,
          reason: error.reason,
        });
      }
      return undefined;
    }
  }
}
