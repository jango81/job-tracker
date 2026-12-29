import type { ExtractionQuotaChargeOutcome } from '../enums/extraction-quota-charge-outcome.enum.js';
import type { ExtractionQuota } from './extraction-quota.interface.js';
import type { ExtractionQuotaReceipt } from './extraction-quota-receipt.interface.js';

/** The attempt was charged: the quota after it and the receipt that returns it. */
export type ExtractionQuotaCharged = {
  readonly outcome: ExtractionQuotaChargeOutcome.CHARGED;
  /** The user's quota after the charge. */
  readonly quota: ExtractionQuota;
  /** Pass it to `refund` if the attempt must be returned. */
  readonly receipt: ExtractionQuotaReceipt;
};

/**
 * Result of `ExtractionQuotaService.charge`, discriminated by `outcome`. A refused charge
 * changes no counter.
 */
export type ExtractionQuotaChargeResult =
  | ExtractionQuotaCharged
  | {
      readonly outcome: ExtractionQuotaChargeOutcome.USER_LIMIT_REACHED;
      /** Whole seconds until the user's quota resets, for `Retry-After`. */
      readonly retryAfterSeconds: number;
    }
  | {
      readonly outcome: ExtractionQuotaChargeOutcome.APPLICATION_LIMIT_REACHED;
    };
