/** Daily limits of the vacancy extraction quota. */
export interface ExtractionQuotaLimits {
  /** Attempts one user may make per UTC day. */
  readonly perUserPerDay: number;
  /** Attempts all users together may make per UTC day. */
  readonly perApplicationPerDay: number;
  /**
   * Attempts a user gets back per UTC day after a failed model call or time limit. Refunds beyond
   * this count leave the attempt spent.
   */
  readonly refundsPerUserPerDay: number;
}
