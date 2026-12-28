import type { ExtractionQuotaChargeOutcome } from '../enums/extraction-quota-charge-outcome.enum.js';
import type { ExtractionQuota } from './extraction-quota.interface.js';
import type { ExtractionQuotaReceipt } from './extraction-quota-receipt.interface.js';

/**
 * Result of `ExtractionQuotaService.charge`, discriminated by `outcome`. A refused charge
 * changes no counter.
 */
export type ExtractionQuotaChargeResult =
  | {
      readonly outcome: ExtractionQuotaChargeOutcome.CHARGED;
      /** The user's quota after the charge. */
      readonly quota: ExtractionQuota;
      /** Pass it to `refund` if the attempt must be returned. */
      readonly receipt: ExtractionQuotaReceipt;
    }
  | {
      readonly outcome: ExtractionQuotaChargeOutcome.USER_LIMIT_REACHED;
      /** Whole seconds until the user's quota resets, for `Retry-After`. */
      readonly retryAfterSeconds: number;
    }
  | {
      readonly outcome: ExtractionQuotaChargeOutcome.APPLICATION_LIMIT_REACHED;
    };
