import type { ExtractionQuotaLimits } from './interfaces/extraction-quota-limits.interface.js';

/**
 * Injection token of the quota limits. The module that provides `ExtractionQuotaService`
 * must provide this token too; production uses {@link DEFAULT_EXTRACTION_QUOTA_LIMITS}.
 */
export const EXTRACTION_QUOTA_LIMITS = Symbol('EXTRACTION_QUOTA_LIMITS');

/**
 * Production limits: 30 attempts per user per UTC day and 300 per application per UTC
 * day. The application counter is shared by all users.
 */
export const DEFAULT_EXTRACTION_QUOTA_LIMITS: ExtractionQuotaLimits = {
  perUserPerDay: 30,
  perApplicationPerDay: 300,
  refundsPerUserPerDay: 5,
};

/** Prefix of every quota key in Redis, so keys of other features never collide with them. */
export const EXTRACTION_QUOTA_KEY_PREFIX = 'extraction-quota';

/**
 * Seconds a day's counters live after the day ends. A refund that arrives shortly after
 * midnight still finds the counter of the day it was charged on; after that the key
 * expires on its own.
 */
export const EXTRACTION_QUOTA_EXPIRY_GRACE_SECONDS = 60 * 60;

/**
 * Longest wait for a refund before the caller moves on. A stalled Redis connection must not
 * hold the error response; the refund may still complete later, and a timeout is logged as a
 * failed refund.
 */
export const EXTRACTION_QUOTA_REFUND_WAIT_MS = 2_000;
