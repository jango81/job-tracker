import type { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource, type Repository } from 'typeorm';
import { User } from '@/users/entities/user.entity.js';
import { USER_EMAIL, USER_PASSWORD_HASH } from '../builders/user.builder.js';
import { createTestApp } from '../utils/create-test-app.js';
import { TestInfrastructure } from '../utils/test-infrastructure.js';

/** SQLSTATE of a unique violation. */
const UNIQUE_VIOLATION = '23505';

/** SQLSTATE of a check constraint violation. */
const CHECK_VIOLATION = '23514';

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
});
