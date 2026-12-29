import type { ExtractionQuota } from './extraction-quota.interface.js';

/** Result of an availability check. Checking changes no counter. */
export interface ExtractionQuotaAvailability {
  /** The user's quota for the current UTC day. */
  readonly quota: ExtractionQuota;
  /** True when the application-wide daily limit is used up. */
  readonly applicationLimitReached: boolean;
}
