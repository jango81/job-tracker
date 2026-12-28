/** Limits of one page read. */
export interface PageLoaderOptions {
  /** Ports the loader may connect to. */
  readonly allowedPorts: readonly number[];
  /** Longest URL the loader requests, in characters after percent-encoding. */
  readonly maxUrlLength: number;
  /** Most redirects followed for one URL. */
  readonly maxRedirects: number;
  /** Largest accepted response body, in bytes. */
  readonly maxBodyBytes: number;
  /** Largest accepted `robots.txt`, in bytes. */
  readonly maxRobotsBytes: number;
  /** Time limit of the whole read (DNS, every request, bodies), in milliseconds. */
  readonly deadlineMs: number;
}
