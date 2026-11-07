/** The request members the problem-details mapper reads. Express `Request` satisfies it. */
export interface MappedRequest {
  /** Original URL, including the query string. */
  originalUrl: string;
  /** Correlation id assigned by the request id middleware. */
  id: unknown;
}
