/**
 * Outcome of the company logo step of one extraction. It is written to the log line as
 * `logoResult` and never changes the draft: without a logo the draft is returned as before.
 */
export enum LogoResult {
  /** The logo was stored as a draft and is returned. */
  READY = 'ready',
  /** Logos are off: object storage is not configured. Nothing was requested. */
  OFF = 'off',
  /** The posting names no logo link. */
  NONE = 'none',
  /** The logo belongs to a company other than the one in the draft (for example a recruiting agency). */
  NAME_MISMATCH = 'name-mismatch',
  /** The logo could not be downloaded, timed out or was refused by the guarded client. */
  NOT_LOADED = 'not-loaded',
  /** The downloaded file is not an accepted image, or it is too large after conversion. */
  BAD_IMAGE = 'bad-image',
  /** The draft could not be stored in Redis in time. */
  NOT_STAGED = 'not-staged',
}
