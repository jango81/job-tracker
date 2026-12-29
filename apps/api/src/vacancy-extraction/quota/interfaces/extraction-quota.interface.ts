/** A user's quota as shown to the client. */
export interface ExtractionQuota {
  /** Attempts per UTC day. */
  readonly limit: number;
  /** Attempts left today; never negative. */
  readonly remaining: number;
  /** Next midnight UTC, ISO 8601 without milliseconds (for example `2026-12-29T00:00:00Z`). */
  readonly resetsAt: string;
}
