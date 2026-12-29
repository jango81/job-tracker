import { HttpsOrLoopbackUrlRule } from './https-or-loopback-url.rule.js';

/** URL protocol allowed for a service host name inside a private network, such as Compose. */
const HTTP_PROTOCOL = 'http:';

/** A query or fragment marker anywhere in the value, including a bare `?` or `#`. */
const QUERY_OR_FRAGMENT_PATTERN = /[?#]/;

/** Any whitespace, including line breaks. The URL parser silently strips some of it. */
const WHITESPACE_PATTERN = /\s/;

/**
 * Checks the S3 URLs. It composes the shared https-or-loopback rule and adds the rules for
 * S3 URLs: no whitespace, query, fragment or credentials. Two checks: the public URL, and the
 * endpoint, which also accepts plain http for a host name without a dot (a Compose service name).
 */
export class S3UrlRule {
  /** The shared rule, used as is so CORS and LLM keep one definition of a safe URL. */
  private readonly httpsOrLoopback = new HttpsOrLoopbackUrlRule();

  /**
   * @param value - Any value; only a string that parses as an absolute URL can pass.
   * @returns `true` for an https URL, or an http URL on `localhost` or `127.0.0.1`.
   */
  isPublicUrl(value: unknown): boolean {
    return (
      this.isStructurallyValid(value) && this.httpsOrLoopback.isAllowed(value)
    );
  }

  /**
   * The endpoint is the service root, so a path is refused: the bucket path belongs to the public
   * URL, and a path here would be sent in front of every object key.
   *
   * @param value - Any value; only a string that parses as an absolute URL can pass.
   * @returns `true` for a root URL (`/` or no path) that `isPublicUrl` accepts, or an http URL
   * whose parsed host name has no dot, such as `http://seaweedfs:8333`.
   */
  isEndpointUrl(value: unknown): boolean {
    return (
      this.isStructurallyValid(value) &&
      this.hasNoPath(value) &&
      (this.httpsOrLoopback.isAllowed(value) || this.isHttpServiceName(value))
    );
  }

  /** Whitespace, query, fragment and credentials are refused on the raw value. */
  private isStructurallyValid(value: unknown): value is string {
    return (
      typeof value === 'string' &&
      !WHITESPACE_PATTERN.test(value) &&
      !QUERY_OR_FRAGMENT_PATTERN.test(value) &&
      URL.canParse(value) &&
      this.hasNoCredentials(value)
    );
  }

  /** Only called after `URL.canParse` accepted the value. */
  private hasNoCredentials(value: string): boolean {
    const { username, password } = new URL(value);
    return username === '' && password === '';
  }

  /** Only called after `URL.canParse` accepted the value. The root path is `/`. */
  private hasNoPath(value: string): boolean {
    return new URL(value).pathname === '/';
  }

  /**
   * Plain http for a host name without a dot. The parsed `hostname` is checked, not the raw
   * text, so numeric forms such as `http://3232235777` (a dotted IP after parsing) are refused.
   * IPv6 literals such as `[::1]` are refused too: they have no dot but are not host names.
   * Only called after `isStructurallyValid` accepted the value.
   */
  private isHttpServiceName(value: string): boolean {
    const { protocol, hostname } = new URL(value);
    return (
      protocol === HTTP_PROTOCOL &&
      !hostname.includes('.') &&
      !hostname.startsWith('[')
    );
  }
}
