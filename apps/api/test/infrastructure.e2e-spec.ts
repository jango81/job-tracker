import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Redis } from 'ioredis';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { HEALTH_PATH, REDIS_CLIENT } from '@/common/constants.js';
import { E2E_POSTGRES_DB } from './setup/e2e.constants.js';
import { createTestApp } from './utils/create-test-app.js';
import { TestInfrastructure } from './utils/test-infrastructure.js';

const LEFTOVER_KEY = 'e2e:leftover';

describe('e2e infrastructure', () => {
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

  it('connects the app to the dedicated e2e database', async () => {
    const rows: { name: string }[] = await app
      .get(DataSource)
      .query('SELECT current_database() AS name');

    expect(rows).toEqual([{ name: E2E_POSTGRES_DB }]);
  });

  it('applies the migrations before the suites run', async () => {
    const rows: { table: string | null }[] = await app
      .get(DataSource)
      .query(`SELECT to_regclass('public.migrations')::text AS table`);

    expect(rows).toEqual([{ table: 'migrations' }]);
  });

  it('reports the real PostgreSQL and Redis as up', async () => {
    const response = await request(app.getHttpServer()).get(HEALTH_PATH);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      info: { database: { status: 'up' }, redis: { status: 'up' } },
    });
  });

  it('removes every key of the Redis test database on reset', async () => {
    const redis = app.get<Redis>(REDIS_CLIENT);
    await redis.set(LEFTOVER_KEY, 'value');

    await infrastructure.reset();

    expect(await redis.dbsize()).toBe(0);
  });
});
