import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { REDIS_CLIENT } from '@/common/constants.js';
import { ErrorCodeReader } from '@/common/utils/error-code-reader.js';
import { DependencyUnavailableException } from '@/exceptions/generic/dependency-unavailable.exception.js';
import { ExtractionQuotaChargeOutcome } from './enums/extraction-quota-charge-outcome.enum.js';
import {
  DEFAULT_EXTRACTION_QUOTA_LIMITS,
  EXTRACTION_QUOTA_KEY_PREFIX,
  EXTRACTION_QUOTA_LIMITS,
  EXTRACTION_QUOTA_REFUND_WAIT_MS,
} from './extraction-quota.constants.js';
import {
  CHARGE_REPLY_OUTCOMES,
  CHARGE_SCRIPT,
  REFUND_REPLY_RETURNED,
  REFUND_SCRIPT,
} from './extraction-quota.scripts.js';
import { ExtractionQuotaWindow } from './extraction-quota-window.js';
import type { ExtractionQuota } from './interfaces/extraction-quota.interface.js';
import type { ExtractionQuotaAvailability } from './interfaces/extraction-quota-availability.interface.js';
import type { ExtractionQuotaChargeResult } from './interfaces/extraction-quota-charge-result.type.js';
import type { ExtractionQuotaDay } from './interfaces/extraction-quota-day.interface.js';
import type { ExtractionQuotaLimits } from './interfaces/extraction-quota-limits.interface.js';
import type { ExtractionQuotaReceipt } from './interfaces/extraction-quota-receipt.interface.js';

/** The charge script reads and writes the user's and the application's counter. */
const CHARGE_KEY_COUNT = 2;
/** The refund script reads and writes the user's counter, the refund marker and the user's refund counter. */
const REFUND_KEY_COUNT = 3;

/**
 * Daily quota of vacancy extraction attempts, kept in Redis so that every API instance
 * shares the counters. Two limits apply: one per user and one for the whole application.
 * Days are UTC and counters reset at midnight UTC.
 *
 * The service fails closed: when Redis cannot answer a check or a charge, the caller gets
 * a `DependencyUnavailableException`. A failed refund never throws, so it cannot hide
 * the failure that caused it.
 */
@Injectable()
export class ExtractionQuotaService {
  private readonly logger = new Logger(ExtractionQuotaService.name);

  /**
   * @param redis - Shared Redis client (only the commands the scripts need).
   * @param window - Maps instants to UTC quota days.
   * @param errorCodes - Reads error codes for the log without reading messages.
   * @param limits - Daily limits; the production defaults apply when none is provided.
   */
  constructor(
    @Inject(REDIS_CLIENT)
    private readonly redis: Pick<Redis, 'eval' | 'mget'>,
    private readonly window: ExtractionQuotaWindow,
    private readonly errorCodes: ErrorCodeReader,
    @Optional()
    @Inject(EXTRACTION_QUOTA_LIMITS)
    private readonly limits: ExtractionQuotaLimits = DEFAULT_EXTRACTION_QUOTA_LIMITS,
  ) {}

  /**
   * Reports the user's quota for the current UTC day and whether the application-wide
   * limit is used up. It changes no counter.
   *
   * @param userId - Owner of the attempts.
   * @returns The quota (`remaining` never negative) and the application limit flag.
   * @throws DependencyUnavailableException when Redis cannot be read; the Redis error is the cause.
   */
  async getAvailability(userId: string): Promise<ExtractionQuotaAvailability> {
    const day = this.window.current();
    const [userCount, applicationCount] = await this.readCounters(userId, day);
    return {
      quota: this.toQuota(userCount, day),
      applicationLimitReached:
        applicationCount >= this.limits.perApplicationPerDay,
    };
  }

  /**
   * Charges one attempt to the user and the application, or neither. The check and the
   * increments run as one Redis script, so parallel calls never exceed a limit.
   *
   * @param userId - Owner of the attempt.
   * @returns `CHARGED` with the quota after the charge and a receipt for `refund`, or the
   * reason of the refusal. A refused charge changes no counter.
   * @throws DependencyUnavailableException when Redis fails or answers unexpectedly; the
   * cause is kept for the log.
   */
  async charge(userId: string): Promise<ExtractionQuotaChargeResult> {
    const day = this.window.current();
    const chargeId = randomUUID();
    const reply = await this.runRedis(async () =>
      this.parseChargeReply(
        await this.redis.eval(
          CHARGE_SCRIPT,
          CHARGE_KEY_COUNT,
          this.userKey(userId, day.day),
          this.applicationKey(day.day),
          this.limits.perUserPerDay,
          this.limits.perApplicationPerDay,
          day.expiresAtUnix,
        ),
      ),
    );
    return this.toChargeResult(reply, { userId, chargeId, day });
  }

  /**
   * Returns one user attempt to the day it was charged on, also when midnight has passed
   * since. The application counter is not refunded. A second refund of the same receipt
   * does nothing. Each user gets at most `refundsPerUserPerDay` refunds per day; after that
   * the attempt stays spent. The counter never drops below zero.
   *
   * A failure is logged as a warning and not thrown, so it cannot hide the failure of the
   * request that is being refunded.
   *
   * @param receipt - The receipt returned by `charge`.
   * @returns `true` when the attempt was returned; `false` when it was not (already refunded,
   * the day's refund limit is used up, or the refund failed or timed out).
   */
  async refund(receipt: ExtractionQuotaReceipt): Promise<boolean> {
    const day = this.window.forDay(receipt.day);
    try {
      const reply = await this.withinRefundWait(
        this.redis.eval(
          REFUND_SCRIPT,
          REFUND_KEY_COUNT,
          this.userKey(receipt.userId, receipt.day),
          this.refundKey(receipt.chargeId),
          this.refundCountKey(receipt.userId, receipt.day),
          day.expiresAtUnix,
          this.limits.refundsPerUserPerDay,
        ),
      );
      return reply === REFUND_REPLY_RETURNED;
    } catch (error: unknown) {
      this.logger.warn({
        msg: 'failed to refund extraction attempt',
        userId: receipt.userId,
        errorCode: this.errorCodes.read(error),
      });
      return false;
    }
  }

  /**
   * Waits for a refund at most `EXTRACTION_QUOTA_REFUND_WAIT_MS`. The operation itself is not
   * cancelled; if it completes later, the refund still counts.
   *
   * @throws Error when the wait is over; the caller logs it like any failed refund.
   */
  private async withinRefundWait<T>(operation: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(
        () => reject(new Error('refund wait is over')),
        EXTRACTION_QUOTA_REFUND_WAIT_MS,
      );
    });
    try {
      return await Promise.race([operation, limit]);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Reads the user's and the application's counters of the day in one round trip.
   *
   * @returns `[userCount, applicationCount]`; a missing counter counts as zero.
   */
  private async readCounters(
    userId: string,
    day: ExtractionQuotaDay,
  ): Promise<[number, number]> {
    const values = await this.runRedis(() =>
      this.redis.mget(
        this.userKey(userId, day.day),
        this.applicationKey(day.day),
      ),
    );
    return [Number(values[0] ?? 0), Number(values[1] ?? 0)];
  }

  /**
   * Maps the reply of the charge script to a domain result.
   *
   * @param reply - Parsed reply: the outcome and the user's counter after the call.
   * @param charge - Identifiers and day of the attempt.
   * @returns The discriminated result of `charge`.
   */
  private toChargeResult(
    reply: { outcome: ExtractionQuotaChargeOutcome; userCount: number },
    charge: { userId: string; chargeId: string; day: ExtractionQuotaDay },
  ): ExtractionQuotaChargeResult {
    if (reply.outcome === ExtractionQuotaChargeOutcome.USER_LIMIT_REACHED) {
      return {
        outcome: ExtractionQuotaChargeOutcome.USER_LIMIT_REACHED,
        retryAfterSeconds: this.window.secondsUntilReset(charge.day),
      };
    }
    if (
      reply.outcome === ExtractionQuotaChargeOutcome.APPLICATION_LIMIT_REACHED
    ) {
      return {
        outcome: ExtractionQuotaChargeOutcome.APPLICATION_LIMIT_REACHED,
      };
    }
    return {
      outcome: ExtractionQuotaChargeOutcome.CHARGED,
      quota: this.toQuota(reply.userCount, charge.day),
      receipt: {
        userId: charge.userId,
        day: charge.day.day,
        chargeId: charge.chargeId,
      },
    };
  }

  /**
   * Validates the raw reply of the charge script.
   *
   * @param reply - Whatever Redis returned.
   * @returns The outcome and the user's counter.
   * @throws TypeError when the reply does not have the expected shape.
   */
  private parseChargeReply(reply: unknown): {
    outcome: ExtractionQuotaChargeOutcome;
    userCount: number;
  } {
    const [code, userCount] = Array.isArray(reply) ? reply : [];
    const outcome =
      typeof code === 'number' ? CHARGE_REPLY_OUTCOMES[code] : undefined;
    if (outcome === undefined || typeof userCount !== 'number') {
      throw new TypeError('unexpected reply from the extraction quota script');
    }
    return { outcome, userCount };
  }

  /**
   * Builds the quota shown to the client. `remaining` is clamped at zero.
   *
   * @param userCount - Attempts charged to the user on the day.
   * @param day - The day the quota belongs to.
   */
  private toQuota(userCount: number, day: ExtractionQuotaDay): ExtractionQuota {
    return {
      limit: this.limits.perUserPerDay,
      remaining: Math.max(0, this.limits.perUserPerDay - userCount),
      resetsAt: day.resetsAt,
    };
  }

  /**
   * Runs a Redis operation and turns any failure into a `DependencyUnavailableException`,
   * keeping the original error as the cause.
   *
   * @param operation - The Redis call.
   * @throws DependencyUnavailableException when the operation fails.
   */
  private async runRedis<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error: unknown) {
      throw new DependencyUnavailableException(undefined, { cause: error });
    }
  }

  /** Redis key of one user's counter on one UTC day. */
  private userKey(userId: string, day: string): string {
    return `${EXTRACTION_QUOTA_KEY_PREFIX}:user:${userId}:${day}`;
  }

  /** Redis key of the application-wide counter on one UTC day. */
  private applicationKey(day: string): string {
    return `${EXTRACTION_QUOTA_KEY_PREFIX}:application:${day}`;
  }

  /** Redis key of the marker that records a refunded charge. */
  private refundKey(chargeId: string): string {
    return `${EXTRACTION_QUOTA_KEY_PREFIX}:refund:${chargeId}`;
  }

  /** Redis key of the number of refunds one user got on one UTC day. */
  private refundCountKey(userId: string, day: string): string {
    return `${EXTRACTION_QUOTA_KEY_PREFIX}:refunds:${userId}:${day}`;
  }
}
