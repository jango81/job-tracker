/** Why a page could not be loaded. For logs and internal decisions only, never for the API client. */
export enum PageFailureReason {
  /** Not an absolute `http(s)` URL, or it contains credentials. */
  INVALID_URL = 'invalid-url',
  URL_TOO_LONG = 'url-too-long',
  FORBIDDEN_PORT = 'forbidden-port',
  /** The host is, or resolves to, at least one address that is not public. */
  FORBIDDEN_ADDRESS = 'forbidden-address',
  DNS_FAILURE = 'dns-failure',
  /** Refused, reset or broken connection, or a malformed response. */
  CONNECTION_FAILURE = 'connection-failure',
  TLS_FAILURE = 'tls-failure',
  TIMEOUT = 'timeout',
  /** A redirect without a `Location`. */
  INVALID_REDIRECT = 'invalid-redirect',
  TOO_MANY_REDIRECTS = 'too-many-redirects',
  /** A final status outside 2xx; see `PageLoadError.status`. */
  BAD_STATUS = 'bad-status',
  UNSUPPORTED_ENCODING = 'unsupported-encoding',
  UNSUPPORTED_CONTENT_TYPE = 'unsupported-content-type',
  TOO_LARGE = 'too-large',
  /** Elements are nested deeper than any real page needs. */
  TOO_DEEP = 'too-deep',
  ROBOTS_DISALLOWED = 'robots-disallowed',
  /** `robots.txt` could not be read or costs too much to apply, so the page is not read. */
  ROBOTS_UNAVAILABLE = 'robots-unavailable',
}
