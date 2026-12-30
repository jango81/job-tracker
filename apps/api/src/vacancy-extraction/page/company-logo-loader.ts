import { Injectable, Logger } from '@nestjs/common';
import { LOGO_IMAGE_LIMITS } from '@/company-logos/company-logos.constants.js';
import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { PageLoadError } from './exceptions/page-load.error.js';
import { GuardedHttpClient } from './guarded-http-client.js';
import { RobotsPolicy } from './robots-policy.js';

const LOGO_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif';

/**
 * Downloads the employer logo link of a job posting. The link is untrusted, so it goes
 * through `GuardedHttpClient` and `robots.txt` like a page. A missing logo is normal:
 * every load failure gives `null`, and the caller records the outcome.
 */
@Injectable()
export class CompanyLogoLoader {
  private readonly logger = new Logger(CompanyLogoLoader.name);

  constructor(
    private readonly client: GuardedHttpClient,
    private readonly robots: RobotsPolicy,
  ) {}

  /**
   * Loads a logo image. The caller sets the time limit through `signal`.
   *
   * @param link - Absolute logo URL from the posting; it is untrusted.
   * @param signal - Signal of the caller; it also stops the request.
   * @returns The raw image bytes, or `null` when the logo cannot be loaded.
   * @throws The abort reason of the signal, unchanged, when it is aborted.
   * @throws Any error that is not a `PageLoadError`, unchanged.
   */
  async load(link: string, signal: AbortSignal): Promise<Buffer | null> {
    const robots = this.robots.startRead(signal);
    try {
      // No `allowedContentTypes`: CDNs often send a wrong type, and the image decoder
      // decides what the bytes are.
      const { body } = await this.client.get({
        url: link,
        accept: LOGO_ACCEPT,
        maxBodyBytes: LOGO_IMAGE_LIMITS.maxInputBytes,
        signal,
        beforeRequest: (hop) => robots.assertAllowed(hop),
      });
      return body;
    } catch (error) {
      signal.throwIfAborted();
      if (!(error instanceof PageLoadError)) {
        throw error;
      }
      this.logFailure(error);
      return null;
    }
  }

  /** Logs only a refused internal address, which may be an attack. The link is never logged. */
  private logFailure({ reason }: PageLoadError): void {
    if (reason === PageFailureReason.FORBIDDEN_ADDRESS) {
      this.logger.warn({ msg: 'company logo refused', reason });
    }
  }
}
