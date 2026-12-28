import type { ExtractionQuota } from './extraction-quota.interface.js';
import type { ExtractionQuotaReceipt } from './extraction-quota-receipt.interface.js';

/** An attempt that was charged: the quota after it and the receipt that returns it. */
export interface VacancyExtractionCharge {
  /** The user's quota after the charge. */
  readonly quota: ExtractionQuota;

  /** Pass it to `ExtractionQuotaService.refund` to return the attempt. */
  readonly receipt: ExtractionQuotaReceipt;
}
