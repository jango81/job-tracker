/** What happened to the company logo of one extraction, as written to the log line. */
export enum LogoLogResult {
  /** The logo is stored and claimed for the user. */
  STORED = 'stored',
  /** The page offers no address that may hold the logo. */
  NONE = 'none',
  /** There were addresses, but none gave an acceptable image. */
  REFUSED = 'refused',
  /** Time limit, client gone, full queue, storage or claim failure, or an unexpected error. */
  FAILED = 'failed',
  /** Logo storage is not configured. */
  OFF = 'off',
}
