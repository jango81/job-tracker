/**
 * Proof of one charged attempt, handed back to `ExtractionQuotaService.refund`. It names
 * the UTC day of the charge, so a refund after midnight returns the attempt to that day.
 */
export interface ExtractionQuotaReceipt {
  /** Owner of the charged attempt. */
  readonly userId: string;
  /** UTC day of the charge, as `YYYY-MM-DD`. */
  readonly day: string;
  /** Unique id of the charge; a second refund with the same id does nothing. */
  readonly chargeId: string;
}
