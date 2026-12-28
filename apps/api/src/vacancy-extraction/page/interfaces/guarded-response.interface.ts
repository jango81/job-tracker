/** A successful (2xx) response of `GuardedHttpClient`. */
export interface GuardedResponse {
  /** URL that answered, after redirects. */
  readonly url: URL;
  /** Raw `Content-Type` header. */
  readonly contentType: string | undefined;
  /** Raw body, within the size limit. */
  readonly body: Buffer;
}
