/**
 * Result of one vacancy extraction request, as written to the log line. It is for logs
 * only: the API answers with problem types instead.
 */
export enum ExtractionLogResult {
  /** A draft was returned and the attempt is spent. */
  SUCCESS = 'success',
  /** The page holds no single vacancy, or the model found no company or role. */
  NOT_RECOGNISED = 'not recognised',
  /** The page could not be read: dead link, refusal, internal address, not HTML and so on. */
  PAGE_UNAVAILABLE = 'page unavailable',
  /** The user's daily limit or the application-wide daily limit refused the request. */
  LIMIT = 'limit',
  /** The user already has an extraction running or queued; refused before any page read. */
  ALREADY_RUNNING = 'already running',
  /** The model failed; the attempt was returned to the user. */
  MODEL_FAILED = 'model failed',
  /** The total time limit passed; the attempt was returned to the user. */
  TIMEOUT = 'timeout',
  /** The client disconnected before the answer was sent. */
  CANCELLED = 'cancelled',
  /** The feature is not configured, the storage failed, the page queue is full, or an unexpected error happened. */
  UNAVAILABLE = 'unavailable',
}
