import { Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { ErrorCodeReader } from '@/common/utils/error-code-reader.js';
import { TimeoutRunner } from '@/common/utils/timeout-runner.js';
import { DependencyUnavailableException } from '@/exceptions/generic/dependency-unavailable.exception.js';
import { ExtractionQuotaChargeOutcome } from './enums/extraction-quota-charge-outcome.enum.js';
import { DEFAULT_EXTRACTION_QUOTA_LIMITS } from './extraction-quota.constants.js';
import { ExtractionQuotaService } from './extraction-quota.service.js';
import { ExtractionQuotaWindow } from './extraction-quota-window.js';
import type { ExtractionQuotaReceipt } from './interfaces/extraction-quota-receipt.interface.js';

const USER_ID = 'user-1';
const NOON_UTC = '2026-12-28T12:00:00.000Z';
const ONE_MS_BEFORE_MIDNIGHT_UTC = '2026-12-28T23:59:59.999Z';
const MIDNIGHT_UTC = '2026-12-29T00:00:00.000Z';
const REDIS_ERROR_CODE = 'ECONNREFUSED';

/** Double of the two Redis commands the service uses; each test sets its replies. */
class RedisDouble implements Pick<Redis, 'eval' | 'mget'> {
  readonly eval = vi.fn<(...args: unknown[]) => Promise<unknown>>();
  readonly mget = vi.fn<(...keys: unknown[]) => Promise<(string | null)[]>>();
}

/** A Redis error with a code, as ioredis reports a refused connection. */
function buildRedisError(): Error {
  return Object.assign(new Error('connect failed at 10.0.0.5:6379'), {
    code: REDIS_ERROR_CODE,
  });
}

describe('ExtractionQuotaService', () => {
  let redis: RedisDouble;
  let service: ExtractionQuotaService;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date(NOON_UTC));
    redis = new RedisDouble();
    service = new ExtractionQuotaService(
      redis,
      new ExtractionQuotaWindow(),
      new ErrorCodeReader(),
      new TimeoutRunner(),
      DEFAULT_EXTRACTION_QUOTA_LIMITS,
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('getAvailability', () => {
    it('returns the full daily limit and the next midnight UTC when nothing was charged today', async () => {
      redis.mget.mockResolvedValue([null, null]);

      const availability = await service.getAvailability(USER_ID);

      expect(availability).toEqual({
        quota: { limit: 30, remaining: 30, resetsAt: '2026-12-29T00:00:00Z' },
        applicationLimitReached: false,
      });
    });

    it('subtracts the attempts already charged today from the remaining quota', async () => {
      redis.mget.mockResolvedValue(['5', '9']);

      const availability = await service.getAvailability(USER_ID);

      expect(availability.quota.remaining).toBe(25);
    });

    it('reports zero remaining, never a negative number, when the counter is above the limit', async () => {
      redis.mget.mockResolvedValue(['31', null]);

      const availability = await service.getAvailability(USER_ID);

      expect(availability.quota.remaining).toBe(0);
    });

    it('reports the application limit as used up when its counter reached the limit', async () => {
      redis.mget.mockResolvedValue([null, '300']);

      const availability = await service.getAvailability(USER_ID);

      expect(availability.applicationLimitReached).toBe(true);
    });

    it('throws DependencyUnavailableException when Redis cannot be read', async () => {
      redis.mget.mockRejectedValue(buildRedisError());

      await expect(service.getAvailability(USER_ID)).rejects.toBeInstanceOf(
        DependencyUnavailableException,
      );
    });

    it('keeps the Redis error as the cause of the unavailable exception', async () => {
      const redisError = buildRedisError();
      redis.mget.mockRejectedValue(redisError);

      await expect(service.getAvailability(USER_ID)).rejects.toMatchObject({
        cause: redisError,
      });
    });
  });

  describe('charge', () => {
    it('charges the attempt and returns the quota after it when both limits allow it', async () => {
      redis.eval.mockResolvedValue([0, 6, 20]);

      const result = await service.charge(USER_ID);

      expect(result).toMatchObject({
        outcome: ExtractionQuotaChargeOutcome.CHARGED,
        quota: { limit: 30, remaining: 24, resetsAt: '2026-12-29T00:00:00Z' },
        receipt: { userId: USER_ID, day: '2026-12-28' },
      });
    });

    it('reports the user limit with the whole seconds until midnight UTC when the day is used up', async () => {
      redis.eval.mockResolvedValue([1, 30, 20]);

      const result = await service.charge(USER_ID);

      expect(result).toEqual({
        outcome: ExtractionQuotaChargeOutcome.USER_LIMIT_REACHED,
        retryAfterSeconds: 43200,
      });
    });

    it('reports the application limit when the application-wide day is used up', async () => {
      redis.eval.mockResolvedValue([2, 5, 300]);

      const result = await service.charge(USER_ID);

      expect(result).toEqual({
        outcome: ExtractionQuotaChargeOutcome.APPLICATION_LIMIT_REACHED,
      });
    });

    it('counts the charge on the UTC day that is still running one millisecond before midnight', async () => {
      vi.setSystemTime(new Date(ONE_MS_BEFORE_MIDNIGHT_UTC));
      redis.eval.mockResolvedValue([0, 1, 1]);

      const result = await service.charge(USER_ID);

      expect(result).toMatchObject({
        quota: { remaining: 29, resetsAt: '2026-12-29T00:00:00Z' },
        receipt: { day: '2026-12-28' },
      });
    });

    it('starts the next UTC day at the exact midnight', async () => {
      vi.setSystemTime(new Date(MIDNIGHT_UTC));
      redis.eval.mockResolvedValue([0, 1, 1]);

      const result = await service.charge(USER_ID);

      expect(result).toMatchObject({
        quota: { remaining: 29, resetsAt: '2026-12-30T00:00:00Z' },
        receipt: { day: '2026-12-29' },
      });
    });

    it('reports one second of retry when the reset is one millisecond away', async () => {
      vi.setSystemTime(new Date(ONE_MS_BEFORE_MIDNIGHT_UTC));
      redis.eval.mockResolvedValue([1, 30, 20]);

      const result = await service.charge(USER_ID);

      expect(result).toEqual({
        outcome: ExtractionQuotaChargeOutcome.USER_LIMIT_REACHED,
        retryAfterSeconds: 1,
      });
    });

    it('throws DependencyUnavailableException when the charge script fails', async () => {
      redis.eval.mockRejectedValue(buildRedisError());

      await expect(service.charge(USER_ID)).rejects.toBeInstanceOf(
        DependencyUnavailableException,
      );
    });

    it('keeps the Redis error as the cause when the charge script fails', async () => {
      const redisError = buildRedisError();
      redis.eval.mockRejectedValue(redisError);

      await expect(service.charge(USER_ID)).rejects.toMatchObject({
        cause: redisError,
      });
    });

    it('throws DependencyUnavailableException when the script replies with an unknown shape', async () => {
      redis.eval.mockResolvedValue('OK');

      await expect(service.charge(USER_ID)).rejects.toBeInstanceOf(
        DependencyUnavailableException,
      );
    });
  });

  describe('refund', () => {
    it('returns true when the script returned the attempt', async () => {
      redis.eval.mockResolvedValue(1);

      await expect(service.refund(RECEIPT)).resolves.toBe(true);
    });

    it('returns false when the day refund limit is used up', async () => {
      redis.eval.mockResolvedValue(2);

      await expect(service.refund(RECEIPT)).resolves.toBe(false);
    });

    it('returns false for a receipt that was refunded before', async () => {
      redis.eval.mockResolvedValue(0);

      await expect(service.refund(RECEIPT)).resolves.toBe(false);
    });

    it('stops waiting for a stalled Redis after the refund wait, logs it and resolves', async () => {
      redis.eval.mockReturnValue(new Promise(() => undefined));
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const pending = service.refund({
        userId: USER_ID,
        day: '2026-12-28',
        chargeId: 'charge-stalled',
      });

      await vi.advanceTimersByTimeAsync(2_000);

      await expect(pending).resolves.toBe(false);
      expect(warn).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID }),
      );
    });

    const RECEIPT: ExtractionQuotaReceipt = {
      userId: USER_ID,
      day: '2026-12-28',
      chargeId: 'charge-1',
    };

    it('resolves without throwing when Redis fails, so the original failure is not hidden', async () => {
      redis.eval.mockRejectedValue(buildRedisError());
      vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

      await expect(service.refund(RECEIPT)).resolves.toBe(false);
    });

    it('logs a warning with the user id and the error code when Redis fails', async () => {
      redis.eval.mockRejectedValue(buildRedisError());
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);

      await service.refund(RECEIPT);

      expect(warn).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: USER_ID,
          errorCode: REDIS_ERROR_CODE,
        }),
      );
    });
  });
});
