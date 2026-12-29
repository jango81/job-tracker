/** The UTC quota day that an instant or a receipt belongs to. */
export interface ExtractionQuotaDay {
  /** The day as `YYYY-MM-DD`. */
  readonly day: string;
  /** Next midnight UTC, ISO 8601 without milliseconds. */
  readonly resetsAt: string;
  /** Unix time in seconds after which the day's Redis keys expire. */
  readonly expiresAtUnix: number;
}
