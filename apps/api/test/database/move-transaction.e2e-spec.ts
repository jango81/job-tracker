import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource, EntityManager } from 'typeorm';
import { APPLICATIONS_ROUTE } from '@/applications/applications.constants.js';
import { Application } from '@/applications/entities/application.entity.js';
import { StatusHistoryEntry } from '@/applications/entities/status-history-entry.entity.js';
import { ApplicationStatus } from '@/applications/enums/application-status.enum.js';
import { BoardPositionService } from '@/board/board-position.service.js';
import { API_PREFIX, API_VERSION } from '@/common/constants.js';
import { UsersService } from '@/users/users.service.js';
import {
  APPLICATION_COMPANY,
  APPLICATION_ROLE,
} from '../builders/application.builder.js';
import { ArrivalBarrier } from '../utils/arrival-barrier.js';
import { createTestApp } from '../utils/create-test-app.js';
import {
  ApplicationSeeder,
  SEEDED_UPDATED_AT,
} from '../utils/seed-applications.js';
import { TestInfrastructure } from '../utils/test-infrastructure.js';
import { type RegisteredUser, registerUser } from '../utils/test-users.js';

const APPLICATIONS_PATH = `/${API_PREFIX}/v${API_VERSION}/${APPLICATIONS_ROUTE}`;
const OWNER_EMAIL = 'jane.doe@example.com';
const INTERNAL_ERROR_TYPE = 'https://job-tracker.example/errors/internal-error';
const PROBLEM_CONTENT_TYPE = /^application\/problem\+json/;

/** Message of the injected failure; it must never reach the response body. */
const INJECTED_FAILURE_MESSAGE = 'injected failure for the rollback test';

const { WISHLIST, APPLIED } = ApplicationStatus;

/** The smallest valid create body. */
const MINIMAL_BODY = { company: APPLICATION_COMPANY, role: APPLICATION_ROLE };

/** The `EntityManager.insert` signature, for the call-through of the failure injection. */
type InsertMethod = (
  this: EntityManager,
  ...args: Parameters<EntityManager['insert']>
) => ReturnType<EntityManager['insert']>;

/**
 * Makes every `EntityManager.insert` of a status history entry fail and lets other
 * inserts through. The original is read from the property descriptor, so no unbound
 * method is referenced.
 */
function failStatusHistoryInserts(): void {
  const descriptor = Object.getOwnPropertyDescriptor(
    EntityManager.prototype,
    'insert',
  );
  if (typeof descriptor?.value !== 'function') {
    throw new Error('EntityManager.insert is not a method');
  }
  const original: InsertMethod = descriptor.value;
  vi.spyOn(EntityManager.prototype, 'insert').mockImplementation(function (
    this: EntityManager,
    ...args: Parameters<EntityManager['insert']>
  ) {
    if (args[0] === StatusHistoryEntry) {
      return Promise.reject(new Error(INJECTED_FAILURE_MESSAGE));
    }
    return original.apply(this, args);
  });
}

describe('card move transaction (e2e)', () => {
  let app: NestExpressApplication;
  let infrastructure: TestInfrastructure;
  let dataSource: DataSource;
  let seeder: ApplicationSeeder;
  let owner: RegisteredUser;

  beforeAll(async () => {
    app = await createTestApp();
    infrastructure = new TestInfrastructure(app);
    dataSource = app.get(DataSource);
    seeder = new ApplicationSeeder(dataSource);
  });

  beforeEach(async () => {
    await infrastructure.reset();
    owner = await registerUser(app, OWNER_EMAIL);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  /** Sends `PATCH /applications/:id/move` as the owner. */
  function move(
    id: string,
    status: ApplicationStatus,
    position: number,
  ): request.Test {
    return request(app.getHttpServer())
      .patch(`${APPLICATIONS_PATH}/${id}/move`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ status, position });
  }

  /** Sends `POST /applications` as the owner; the card lands in the given column. */
  function create(status: ApplicationStatus): request.Test {
    return request(app.getHttpServer())
      .post(APPLICATIONS_PATH)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ ...MINIMAL_BODY, status });
  }

  /** Sends `DELETE /applications/:id` as the owner. */
  function remove(id: string): request.Test {
    return request(app.getHttpServer())
      .delete(`${APPLICATIONS_PATH}/${id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
  }

  /** The positions of one column of the owner as stored, in position order. */
  async function storedPositions(status: ApplicationStatus): Promise<number[]> {
    const rows = await dataSource.getRepository(Application).find({
      where: { userId: owner.userId, status },
      order: { boardOrder: 'ASC' },
    });
    return rows.map(({ boardOrder }) => boardOrder);
  }

  /** `updated_at` of every card of the owner, as ISO strings. */
  async function storedUpdatedAts(): Promise<string[]> {
    const rows = await dataSource
      .getRepository(Application)
      .findBy({ userId: owner.userId });
    return rows.map(({ updatedAt }) => updatedAt.toISOString());
  }

  /** How many status history entries exist at all. */
  function storedHistoryCount(): Promise<number> {
    return dataSource.getRepository(StatusHistoryEntry).count();
  }

  /**
   * Holds every board lock attempt until `parties` concurrent requests have arrived, so
   * they reach the lock together. The barrier sits before the real lock: placed after it,
   * the first request would hold the lock while waiting for the others, which cannot
   * get past the lock to arrive, and the test would deadlock.
   */
  function holdBoardLocksUntilAllArrive(parties: number): void {
    const users = app.get(UsersService);
    const lockForBoardChange = users.lockForBoardChange.bind(users);
    const barrier = new ArrivalBarrier(parties);
    vi.spyOn(users, 'lockForBoardChange').mockImplementation(
      async (manager, userId) => {
        await barrier.arrive();
        return lockForBoardChange(manager, userId);
      },
    );
  }

  /**
   * Makes the request that reaches the board lock second take it first: the first
   * arrival waits until the second one has been granted the lock, and only then asks
   * for it, so it queues behind the second one. The first request has the earlier
   * transaction start time but is applied last.
   */
  function lockSecondArrivalFirst(): void {
    const users = app.get(UsersService);
    const lockForBoardChange = users.lockForBoardChange.bind(users);
    let arrivals = 0;
    let secondHasLock!: () => void;
    const secondHasLockPromise = new Promise<void>((resolve) => {
      secondHasLock = resolve;
    });
    vi.spyOn(users, 'lockForBoardChange').mockImplementation(
      async (manager, userId) => {
        arrivals += 1;
        if (arrivals === 1) {
          await secondHasLockPromise;
          return lockForBoardChange(manager, userId);
        }
        const found = await lockForBoardChange(manager, userId);
        secondHasLock();
        return found;
      },
    );
  }

  /** The status history of a card of the owner, as the API returns it. */
  async function historyOf(id: string): Promise<
    {
      fromStatus: ApplicationStatus | null;
      toStatus: ApplicationStatus;
    }[]
  > {
    const response = await request(app.getHttpServer())
      .get(`${APPLICATIONS_PATH}/${id}/history`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    return response.body.items;
  }

  /** Asserts that the board is exactly as seeded and no history was written. */
  async function expectBoardUnchanged(): Promise<void> {
    expect(await seeder.readColumn(owner.userId, WISHLIST)).toEqual([
      'A@0',
      'B@1',
      'C@2',
    ]);
    expect(await seeder.readColumn(owner.userId, APPLIED)).toEqual([
      'D@0',
      'E@1',
    ]);
    expect(await storedUpdatedAts()).toEqual(
      Array.from({ length: 5 }, () => SEEDED_UPDATED_AT.toISOString()),
    );
    expect(await storedHistoryCount()).toBe(0);
  }

  describe('rollback when a step fails', () => {
    let wishlistCards: Application[];

    beforeEach(async () => {
      wishlistCards = await seeder.seedColumn(owner.userId, WISHLIST, [
        'A',
        'B',
        'C',
      ]);
      await seeder.seedColumn(owner.userId, APPLIED, ['D', 'E']);
    });

    it('leaves the board unchanged when closing the gap in the source column fails', async () => {
      // The gap in the target column is open and the card has its new status by now.
      vi.spyOn(app.get(BoardPositionService), 'closeGap').mockRejectedValue(
        new Error(INJECTED_FAILURE_MESSAGE),
      );

      const response = await move(wishlistCards[1].id, APPLIED, 1);

      expect(response.status).toBe(500);
      expect(response.type).toMatch(PROBLEM_CONTENT_TYPE);
      expect(response.body).toMatchObject({
        type: INTERNAL_ERROR_TYPE,
        status: 500,
      });
      expect(JSON.stringify(response.body)).not.toContain(
        INJECTED_FAILURE_MESSAGE,
      );
      await expectBoardUnchanged();
    });

    it('leaves the board unchanged when writing the status history fails', async () => {
      // Every board update has run by now; only the history entry is missing.
      failStatusHistoryInserts();

      const response = await move(wishlistCards[1].id, APPLIED, 1);

      expect(response.status).toBe(500);
      expect(response.body).toMatchObject({
        type: INTERNAL_ERROR_TYPE,
        status: 500,
      });
      await expectBoardUnchanged();
    });
  });

  describe('concurrent moves', () => {
    it('keeps one column dense when several cards of it are moved at once', async () => {
      const cards = await seeder.seedColumn(owner.userId, WISHLIST, [
        'A',
        'B',
        'C',
        'D',
        'E',
      ]);
      holdBoardLocksUntilAllArrive(cards.length);

      const responses = await Promise.all([
        move(cards[0].id, WISHLIST, 4),
        move(cards[1].id, WISHLIST, 0),
        move(cards[2].id, WISHLIST, 3),
        move(cards[3].id, WISHLIST, 1),
        move(cards[4].id, WISHLIST, 2),
      ]);

      expect(responses.map((response) => response.status)).toEqual([
        200, 200, 200, 200, 200,
      ]);
      expect(await storedPositions(WISHLIST)).toEqual([0, 1, 2, 3, 4]);
      expect(await storedHistoryCount()).toBe(0);
    });

    it('keeps both columns dense and writes one history entry per card when cards change column at once', async () => {
      const wishlist = await seeder.seedColumn(owner.userId, WISHLIST, [
        'A',
        'B',
        'C',
        'D',
      ]);
      await seeder.seedColumn(owner.userId, APPLIED, ['E', 'F']);
      holdBoardLocksUntilAllArrive(3);

      const responses = await Promise.all([
        move(wishlist[0].id, APPLIED, 0),
        move(wishlist[2].id, APPLIED, 1),
        move(wishlist[3].id, APPLIED, 99),
      ]);

      expect(responses.map((response) => response.status)).toEqual([
        200, 200, 200,
      ]);
      expect(await storedPositions(WISHLIST)).toEqual([0]);
      expect(await storedPositions(APPLIED)).toEqual([0, 1, 2, 3, 4]);
      expect(await storedHistoryCount()).toBe(3);
    });

    it('records the history of one card in the order its moves were applied, not the order the transactions started', async () => {
      const created = await create(WISHLIST);
      const id = String(created.body.id);
      lockSecondArrivalFirst();

      const responses = await Promise.all([
        move(id, APPLIED, 0),
        move(id, ApplicationStatus.INTERVIEW, 0),
      ]);

      expect(responses.map((response) => response.status)).toEqual([200, 200]);
      const history = await historyOf(id);
      // The creation entry plus one entry per move: both moves changed the status.
      expect(history).toHaveLength(3);
      expect(history[0].fromStatus).toBeNull();
      expect(history.slice(1).map(({ fromStatus }) => fromStatus)).toEqual(
        history.slice(0, -1).map(({ toStatus }) => toStatus),
      );
    });
  });

  describe('concurrent move with create and delete', () => {
    it('keeps every touched column dense when a move and two creates run at once', async () => {
      const wishlist = await seeder.seedColumn(owner.userId, WISHLIST, [
        'A',
        'B',
        'C',
      ]);
      await seeder.seedColumn(owner.userId, APPLIED, ['D']);
      holdBoardLocksUntilAllArrive(3);

      const [moved, createdInWishlist, createdInApplied] = await Promise.all([
        move(wishlist[0].id, APPLIED, 0),
        create(WISHLIST),
        create(APPLIED),
      ]);

      expect([
        moved.status,
        createdInWishlist.status,
        createdInApplied.status,
      ]).toEqual([200, 201, 201]);
      // WISHLIST: B, C and the new card. APPLIED: A, D and the new card.
      expect(await storedPositions(WISHLIST)).toEqual([0, 1, 2]);
      expect(await storedPositions(APPLIED)).toEqual([0, 1, 2]);
    });

    it('keeps every touched column dense when a move and a delete run at once', async () => {
      const wishlist = await seeder.seedColumn(owner.userId, WISHLIST, [
        'A',
        'B',
        'C',
      ]);
      await seeder.seedColumn(owner.userId, APPLIED, ['D']);
      holdBoardLocksUntilAllArrive(2);

      const [moved, deleted] = await Promise.all([
        move(wishlist[0].id, APPLIED, 0),
        remove(wishlist[1].id),
      ]);

      expect([moved.status, deleted.status]).toEqual([200, 204]);
      // WISHLIST: C. APPLIED: A and D.
      expect(await storedPositions(WISHLIST)).toEqual([0]);
      expect(await storedPositions(APPLIED)).toEqual([0, 1]);
    });
  });
});
