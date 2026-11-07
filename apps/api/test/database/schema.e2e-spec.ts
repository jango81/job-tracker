import type { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource, type Repository } from 'typeorm';
import { Session } from '@/auth/entities/session.entity.js';
import { User } from '@/users/entities/user.entity.js';
import { USER_EMAIL, USER_PASSWORD_HASH } from '../builders/user.builder.js';
import { createTestApp } from '../utils/create-test-app.js';
import { TestInfrastructure } from '../utils/test-infrastructure.js';

/** SQLSTATE of a unique violation. */
const UNIQUE_VIOLATION = '23505';

/** SQLSTATE of a check constraint violation. */
const CHECK_VIOLATION = '23514';

/** SQLSTATE of a foreign key violation. */
const FOREIGN_KEY_VIOLATION = '23503';

/** A SHA-256 hex digest, the stored form of a refresh token. */
const REFRESH_TOKEN_HASH =
  '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08';

/** Session end, far enough in the future to never matter for the schema tests. */
const SESSION_EXPIRES_AT = new Date('2030-01-01T00:00:00.000Z');

/** Id of a user that does not exist. */
const MISSING_USER_ID = '00000000-0000-4000-8000-000000000000';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('database schema (e2e)', () => {
  let app: NestExpressApplication;
  let infrastructure: TestInfrastructure;

  beforeAll(async () => {
    app = await createTestApp();
    infrastructure = new TestInfrastructure(app);
  });

  beforeEach(async () => {
    await infrastructure.reset();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('users', () => {
    let users: Repository<User>;

    beforeEach(() => {
      users = app.get(DataSource).getRepository(User);
    });

    it('generates the id and the timestamps on insert', async () => {
      const saved = await users.save(
        users.create({ email: USER_EMAIL, passwordHash: USER_PASSWORD_HASH }),
      );

      expect(saved.id).toMatch(UUID_PATTERN);
      expect(saved.createdAt).toBeInstanceOf(Date);
      expect(saved.updatedAt).toBeInstanceOf(Date);
    });

    it('rejects a second user with the same email', async () => {
      await users.insert({
        email: USER_EMAIL,
        passwordHash: USER_PASSWORD_HASH,
      });

      const duplicate = users.insert({
        email: USER_EMAIL,
        passwordHash: USER_PASSWORD_HASH,
      });

      await expect(duplicate).rejects.toMatchObject({
        code: UNIQUE_VIOLATION,
        constraint: 'UQ_users_email',
      });
    });

    it('rejects an email that is not lowercase', async () => {
      const insert = users.insert({
        email: 'Jane.Doe@Example.com',
        passwordHash: USER_PASSWORD_HASH,
      });

      await expect(insert).rejects.toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'CHK_users_email_lowercase',
      });
    });
  });

  describe('sessions', () => {
    let users: Repository<User>;
    let sessions: Repository<Session>;
    let userId: string;

    beforeEach(async () => {
      const dataSource = app.get(DataSource);
      users = dataSource.getRepository(User);
      sessions = dataSource.getRepository(Session);
      const user = await users.save(
        users.create({ email: USER_EMAIL, passwordHash: USER_PASSWORD_HASH }),
      );
      userId = user.id;
    });

    it('deletes the sessions of a user when the user is deleted', async () => {
      await sessions.insert({
        userId,
        refreshTokenHash: REFRESH_TOKEN_HASH,
        expiresAt: SESSION_EXPIRES_AT,
      });

      await users.delete({ id: userId });

      expect(await sessions.countBy({ userId })).toBe(0);
    });

    it('rejects a second session with the same refresh token hash', async () => {
      await sessions.insert({
        userId,
        refreshTokenHash: REFRESH_TOKEN_HASH,
        expiresAt: SESSION_EXPIRES_AT,
      });

      const duplicate = sessions.insert({
        userId,
        refreshTokenHash: REFRESH_TOKEN_HASH,
        expiresAt: SESSION_EXPIRES_AT,
      });

      await expect(duplicate).rejects.toMatchObject({
        code: UNIQUE_VIOLATION,
        constraint: 'UQ_sessions_refresh_token_hash',
      });
    });

    it('rejects a session of a user that does not exist', async () => {
      const insert = sessions.insert({
        userId: MISSING_USER_ID,
        refreshTokenHash: REFRESH_TOKEN_HASH,
        expiresAt: SESSION_EXPIRES_AT,
      });

      await expect(insert).rejects.toMatchObject({
        code: FOREIGN_KEY_VIOLATION,
        constraint: 'FK_sessions_user_id',
      });
    });
  });
});
