/** Hosts the e2e suite may write files to. Compared with the parsed host name, exactly. */
const LOOPBACK_HOSTNAMES: ReadonlySet<string> = new Set([
  'localhost',
  '127.0.0.1',
]);

/** One or more trailing slashes, removed so the public address joins cleanly. */
const TRAILING_SLASHES_PATTERN = /\/+$/;

/**
 * Refuses to let the e2e suite write test files to any object storage but a local one. A
 * developer's shell or `.env` can hold production storage settings; with this check the
 * suite fails before the first test, instead of uploading to production.
 */
export class LoopbackEndpointCheck {
  /**
   * @param endpoint - The `S3_ENDPOINT` the suite is about to use.
   * @returns The endpoint, trimmed, without trailing slashes.
   * @throws Error when the endpoint is not an absolute URL on `localhost` or `127.0.0.1`. The
   * message never contains the endpoint.
   */
  requireLoopback(endpoint: string): string {
    const normalized = endpoint.trim().replace(TRAILING_SLASHES_PATTERN, '');
    if (
      !URL.canParse(normalized) ||
      !LOOPBACK_HOSTNAMES.has(new URL(normalized).hostname)
    ) {
      throw new Error(
        'S3_ENDPOINT must point to localhost or 127.0.0.1: the logo storage e2e tests refuse any other host, so they never write test files to a real bucket.',
      );
    }
    return normalized;
  }
}
