/** A GET request for `GuardedHttpClient`. */
export interface GuardedRequest {
  /** Absolute URL; it is untrusted. */
  readonly url: string;
  /** Value of the `Accept` header. */
  readonly accept: string;
  /**
   * Accepted media types, lowercase and without parameters. A response with another or
   * no content type is refused before its body is read. Every type is accepted when
   * omitted.
   */
  readonly allowedContentTypes?: readonly string[];
  /** Largest accepted body in bytes, when it differs from `PageLoaderOptions.maxBodyBytes`. */
  readonly maxBodyBytes?: number;
  /** Stops the request. The client has no time limit of its own. */
  readonly signal: AbortSignal;
  /**
   * Awaited before every request: the first one and each redirect target. The URL has
   * already passed the URL rules. A rejection stops the read and nothing is sent.
   */
  readonly beforeRequest?: (url: URL) => Promise<void>;
}
