import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Redis } from 'ioredis';
import { REDIS_CLIENT } from '@/common/constants.js';
import { ErrorCodeReader } from '@/common/utils/error-code-reader.js';
import { ExtractionQuotaChargeOutcome } from '@/vacancy-extraction/enums/extraction-quota-charge-outcome.enum.js';
import { EXTRACTION_QUOTA_KEY_PREFIX } from '@/vacancy-extraction/extraction-quota.constants.js';
import { ExtractionQuotaService } from '@/vacancy-extraction/extraction-quota.service.js';
import { ExtractionQuotaWindow } from '@/vacancy-extraction/extraction-quota-window.js';
import type { ExtractionQuotaChargeResult } from '@/vacancy-extraction/interfaces/extraction-quota-charge-result.type.js';
import type { ExtractionQuotaReceipt } from '@/vacancy-extraction/interfaces/extraction-quota-receipt.interface.js';
import { createTestApp } from './utils/create-test-app.js';
import { TestInfrastructure } from './utils/test-infrastructure.js';

/** Small limits, so the tests reach both of them with a handful of charges. */
const LIMITS = { perUserPerDay: 3, perApplicationPerDay: 5 };

/**
 * A day far in the future, so Redis's real clock never expires the keys while a test
 * moves the fake clock around. Expiry is checked against the literal timestamps below.
 */
const NOON_UTC = '2099-12-28T12:00:00.000Z';
const ONE_MS_BEFORE_MIDNIGHT_UTC = '2099-12-28T23:59:59.999Z';
const ONE_MS_AFTER_MIDNIGHT_UTC = '2099-12-29T00:00:00.001Z';
/** 2099-12-29T01:00:00Z: the next midnight plus the one-hour expiry grace. */
const DAY_KEY_EXPIRES_AT_UNIX = 4102189200;

const ALICE_ID = 'user-alice';
const BOB_ID = 'user-bob';
const CAROL_ID = 'user-carol';
const DAN_ID = 'user-dan';

/** Returns the charge result's receipt; fails the test when the charge was refused. */
function receiptOf(
  result: ExtractionQuotaChargeResult,
): ExtractionQuotaReceipt {
  if (result.outcome !== ExtractionQuotaChargeOutcome.CHARGED) {
    throw new Error(`expected a charge, got ${result.outcome}`);
  }
  return result.receipt;
}

/** Counts the results with the given outcome. */
function countOutcome(
  results: ExtractionQuotaChargeResult[],
  outcome: ExtractionQuotaChargeOutcome,
): number {
  return results.filter((result) => result.outcome === outcome).length;
}

describe('vacancy extraction quota with Redis (e2e)', () => {
  let app: NestExpressApplication;
  let infrastructure: TestInfrastructure;
  let redis: Redis;
  let service: ExtractionQuotaService;

  /** Runs `count` charges for one user in parallel. */
  function chargeInParallel(
    userId: string,
    count: number,
  ): Promise<ExtractionQuotaChargeResult[]> {
    return Promise.all(
      Array.from({ length: count }, () => service.charge(userId)),
    );
  }

  /** Redis keys that belong to one user's counters. */
  function userKeys(userId: string): Promise<string[]> {
    return redis.keys(`${EXTRACTION_QUOTA_KEY_PREFIX}:user:${userId}:*`);
  }

  beforeAll(async () => {
    app = await createTestApp();
    infrastructure = new TestInfrastructure(app);
    redis = app.get<Redis>(REDIS_CLIENT);
    service = new ExtractionQuotaService(
      redis,
      new ExtractionQuotaWindow(),
      new ErrorCodeReader(),
      LIMITS,
    );
  });

  beforeEach(async () => {
    await infrastructure.reset();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(NOON_UTC));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('atomic charges', () => {
    it('never charges more attempts than the user limit when charges run in parallel', async () => {
      const results = await chargeInParallel(ALICE_ID, 6);

      expect(countOutcome(results, ExtractionQuotaChargeOutcome.CHARGED)).toBe(
        3,
      );
      expect(
        countOutcome(results, ExtractionQuotaChargeOutcome.USER_LIMIT_REACHED),
      ).toBe(3);
    });

    it('never charges more attempts than the application limit when users charge in parallel', async () => {
      const results = (
        await Promise.all([
          chargeInParallel(ALICE_ID, 2),
          chargeInParallel(BOB_ID, 2),
          chargeInParallel(CAROL_ID, 2),
          chargeInParallel(DAN_ID, 2),
        ])
      ).flat();

      expect(countOutcome(results, ExtractionQuotaChargeOutcome.CHARGED)).toBe(
        5,
      );
      expect(
        countOutcome(
          results,
          ExtractionQuotaChargeOutcome.APPLICATION_LIMIT_REACHED,
        ),
      ).toBe(3);
    });

    it('does not increment the application counter when the user limit refuses a charge', async () => {
      await chargeInParallel(ALICE_ID, 3);

      await service.charge(ALICE_ID);

      // Application counter: 3 after Alice. If the refusal had counted, Bob's second
      // charge would be refused by the application limit.
      const bob = await chargeInParallel(BOB_ID, 2);
      expect(countOutcome(bob, ExtractionQuotaChargeOutcome.CHARGED)).toBe(2);
    });

    it('does not increment the user counter when the application limit refuses a charge', async () => {
      await chargeInParallel(BOB_ID, 2);
      await chargeInParallel(CAROL_ID, 3);

      await service.charge(DAN_ID);

      expect((await service.getAvailability(DAN_ID)).quota.remaining).toBe(3);
    });

    it('reports the user limit when the user and the application limit are both reached', async () => {
      await chargeInParallel(ALICE_ID, 3);
      await chargeInParallel(BOB_ID, 2);

      const result = await service.charge(ALICE_ID);

      expect(result.outcome).toBe(
        ExtractionQuotaChargeOutcome.USER_LIMIT_REACHED,
      );
    });

    it('keeps the users independent: one user at the limit does not block another', async () => {
      await chargeInParallel(ALICE_ID, 3);

      const result = await service.charge(BOB_ID);

      expect(result.outcome).toBe(ExtractionQuotaChargeOutcome.CHARGED);
    });
  });

  describe('availability', () => {
    it('changes no counter when it is checked', async () => {
      await service.getAvailability(ALICE_ID);
      await service.getAvailability(ALICE_ID);

      expect((await service.getAvailability(ALICE_ID)).quota.remaining).toBe(3);
    });

    it('reports the application limit as used up once the charges reached it', async () => {
      await chargeInParallel(BOB_ID, 3);
      await chargeInParallel(CAROL_ID, 2);

      const availability = await service.getAvailability(DAN_ID);

      expect(availability.applicationLimitReached).toBe(true);
    });
  });

  describe('refund', () => {
    it('returns one attempt to the user', async () => {
      const receipt = receiptOf(await service.charge(ALICE_ID));

      await service.refund(receipt);

      expect((await service.getAvailability(ALICE_ID)).quota.remaining).toBe(3);
    });

    it('does not return the application attempt', async () => {
      const receipt = receiptOf(await service.charge(ALICE_ID));
      await service.refund(receipt);

      // Application counter: still 1 after the refund, so Bob and Carol can use the
      // remaining 4 attempts and Dan is refused by the application limit.
      await chargeInParallel(BOB_ID, 2);
      await chargeInParallel(CAROL_ID, 2);

      expect((await service.charge(DAN_ID)).outcome).toBe(
        ExtractionQuotaChargeOutcome.APPLICATION_LIMIT_REACHED,
      );
    });

    it('returns the attempt to the charged day when midnight has passed since the charge', async () => {
      vi.setSystemTime(new Date(ONE_MS_BEFORE_MIDNIGHT_UTC));
      const receipt = receiptOf(await service.charge(ALICE_ID));

      vi.setSystemTime(new Date(ONE_MS_AFTER_MIDNIGHT_UTC));
      await service.refund(receipt);

      vi.setSystemTime(new Date(ONE_MS_BEFORE_MIDNIGHT_UTC));
      expect((await service.getAvailability(ALICE_ID)).quota.remaining).toBe(3);
    });

    it('does nothing when the same receipt is refunded twice', async () => {
      const first = receiptOf(await service.charge(ALICE_ID));
      await service.charge(ALICE_ID);

      await service.refund(first);
      await service.refund(first);

      expect((await service.getAvailability(ALICE_ID)).quota.remaining).toBe(2);
    });

    it('never lowers the counter below zero when a receipt of an uncharged attempt is refunded', async () => {
      const charged = receiptOf(await service.charge(ALICE_ID));
      await service.refund(charged);
      const uncharged: ExtractionQuotaReceipt = {
        userId: ALICE_ID,
        day: charged.day,
        chargeId: 'never-charged',
      };

      await service.refund(uncharged);

      expect((await service.getAvailability(ALICE_ID)).quota.remaining).toBe(3);
    });

    it('does not recreate the day counter after it has expired', async () => {
      await service.charge(ALICE_ID);
      const receipt = receiptOf(await service.charge(ALICE_ID));
      const keys = await userKeys(ALICE_ID);
      await redis.del(...keys);

      await service.refund(receipt);

      expect(await userKeys(ALICE_ID)).toEqual([]);
    });
  });

  describe('key expiry', () => {
    it('expires the user counter one hour after the day ends', async () => {
      await service.charge(ALICE_ID);
      const [key] = await userKeys(ALICE_ID);

      expect(await redis.expiretime(key)).toBe(DAY_KEY_EXPIRES_AT_UNIX);
    });

    it('expires the application counter one hour after the day ends', async () => {
      await service.charge(ALICE_ID);
      const [key] = await redis.keys(
        `${EXTRACTION_QUOTA_KEY_PREFIX}:application:*`,
      );

      expect(await redis.expiretime(key)).toBe(DAY_KEY_EXPIRES_AT_UNIX);
    });
  });
});
