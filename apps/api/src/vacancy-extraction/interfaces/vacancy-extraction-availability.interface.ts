import type { ExtractionAvailabilityStatus } from '../enums/extraction-availability-status.enum.js';
import type { ExtractionQuota } from '../quota/interfaces/extraction-quota.interface.js';

/** Availability of vacancy extraction for one user. */
export interface VacancyExtractionAvailability {
  /** Whether the feature can be used now. */
  readonly status: ExtractionAvailabilityStatus;

  /** The user's quota; `null` when the feature is disabled, so Redis is not read. */
  readonly quota: ExtractionQuota | null;
}
