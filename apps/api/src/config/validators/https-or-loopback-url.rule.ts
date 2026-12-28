/** URL protocol that every outbound or browser-facing URL may use. */
const HTTPS_PROTOCOL = 'https:';

/** URL protocol allowed only for loopback hosts, which never leave the machine. */
const HTTP_PROTOCOL = 'http:';

/**
 * Hosts that may use plain HTTP, compared exactly with the parsed `hostname` (so
 * `localhost.evil.com` does not match). They let a local server, such as a local model
 * or the production image run through docker compose, be used without TLS.
 */
const LOOPBACK_HOSTNAMES: ReadonlySet<string> = new Set([
  'localhost',
  '127.0.0.1',
]);

/**
 * Checks that a value is an absolute URL that may be used without TLS only on loopback:
 * `https://` anywhere, or `http://` for `localhost` and `127.0.0.1`. Shared by the CORS
 * origin validator and the LLM base URL validator, so both use one definition of a safe URL.
 */
export class HttpsOrLoopbackUrlRule {
  /**
   * @param value - Any value; only a string that parses as an absolute URL can pass.
   * @returns `true` for `https://…`, or for `http://…` on a loopback host.
   */
  isAllowed(value: unknown): boolean {
    if (typeof value !== 'string' || !URL.canParse(value)) {
      return false;
    }
    const { protocol, hostname } = new URL(value);
    return (
      protocol === HTTPS_PROTOCOL ||
      (protocol === HTTP_PROTOCOL && LOOPBACK_HOSTNAMES.has(hostname))
    );
  }
}
