/** Daily limits of the vacancy extraction quota. */
export interface ExtractionQuotaLimits {
  /** Attempts one user may make per UTC day. */
  readonly perUserPerDay: number;
  /** Attempts all users together may make per UTC day. */
  readonly perApplicationPerDay: number;
}
