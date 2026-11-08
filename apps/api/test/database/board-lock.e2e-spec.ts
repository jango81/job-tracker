import type { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource, type EntityManager } from 'typeorm';
import { Session } from '@/auth/entities/session.entity.js';
import { User } from '@/users/entities/user.entity.js';
import { UsersService } from '@/users/users.service.js';
import { USER_EMAIL, USER_PASSWORD_HASH } from '../builders/user.builder.js';
import { createTestApp } from '../utils/create-test-app.js';
import { TestInfrastructure } from '../utils/test-infrastructure.js';

/** SQLSTATE of a lock that could not be acquired within `lock_timeout`. */
const LOCK_NOT_AVAILABLE = '55P03';

/**
 * How long the second transaction waits for a lock before PostgreSQL gives up. The
 * first transaction holds its lock for the whole test, so the outcome does not depend
 * on this value; it only bounds how long a blocked statement waits.
 */
const LOCK_TIMEOUT = '200ms';

/** A SHA-256 hex digest, the stored form of a refresh token. */
const REFRESH_TOKEN_HASH =
  '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08';

/** Session end, far enough in the future to never matter here. */
const SESSION_EXPIRES_AT = new Date('2030-01-01T00:00:00.000Z');

describe('UsersService.lockForBoardChange (e2e)', () => {
  let app: NestExpressApplication;
  let infrastructure: TestInfrastructure;
  let dataSource: DataSource;
  let usersService: UsersService;
  let userId: string;

  /**
   * Runs `work` in a second transaction, on its own connection, that gives up waiting
   * for a lock after `LOCK_TIMEOUT` instead of hanging the test.
   */
  const inSecondTransaction = async <T>(
    work: (manager: EntityManager) => Promise<T>,
  ): Promise<T> =>
    dataSource.transaction(async (manager) => {
      await manager.query(`SET LOCAL lock_timeout = '${LOCK_TIMEOUT}'`);
      return work(manager);
    });

  beforeAll(async () => {
    app = await createTestApp();
    infrastructure = new TestInfrastructure(app);
    dataSource = app.get(DataSource);
    usersService = app.get(UsersService);
  });

  beforeEach(async () => {
    await infrastructure.reset();
    const users = dataSource.getRepository(User);
    const user = await users.save(
      users.create({ email: USER_EMAIL, passwordHash: USER_PASSWORD_HASH }),
    );
    userId = user.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('blocks a second board change of the same user while the first holds the lock', async () => {
    const second = dataSource.transaction(async (first) => {
      await usersService.lockForBoardChange(first, userId);
      return inSecondTransaction((manager) =>
        usersService.lockForBoardChange(manager, userId),
      );
    });

    await expect(second).rejects.toMatchObject({ code: LOCK_NOT_AVAILABLE });
  });

  it('does not block a session insert of the same user', async () => {
    const insert = dataSource.transaction(async (first) => {
      await usersService.lockForBoardChange(first, userId);
      return inSecondTransaction((manager) =>
        manager.insert(Session, {
          userId,
          refreshTokenHash: REFRESH_TOKEN_HASH,
          expiresAt: SESSION_EXPIRES_AT,
        }),
      );
    });

    await expect(insert).resolves.toBeDefined();
  });

  it('returns false when the user does not exist', async () => {
    await dataSource.getRepository(User).delete({ id: userId });

    const locked = dataSource.transaction((manager) =>
      usersService.lockForBoardChange(manager, userId),
    );

    await expect(locked).resolves.toBe(false);
  });
});
