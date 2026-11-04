import type { NestExpressApplication } from '@nestjs/platform-express';
import type { HealthIndicatorResult } from '@nestjs/terminus';
import request from 'supertest';
import {
  API_PREFIX,
  DATABASE_DOWN_MESSAGE,
  HEALTH_PATH,
  HEALTH_ROUTE,
  REDIS_DOWN_MESSAGE,
} from '../src/common/constants.js';
import { DatabaseHealthIndicator } from '../src/health/database.health.js';
import { RedisHealthIndicator } from '../src/health/redis.health.js';
import { createTestApp } from './utils/create-test-app.js';

const databaseUp: HealthIndicatorResult = { database: { status: 'up' } };
const databaseDown: HealthIndicatorResult = {
  database: { status: 'down', message: DATABASE_DOWN_MESSAGE },
};
const redisUp: HealthIndicatorResult = { redis: { status: 'up' } };
const redisDown: HealthIndicatorResult = {
  redis: { status: 'down', message: REDIS_DOWN_MESSAGE },
};

describe('GET /api/v1/health (e2e)', () => {
  const databaseResult = vi.fn<() => Promise<HealthIndicatorResult>>();
  const redisResult = vi.fn<() => Promise<HealthIndicatorResult>>();
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp({
      override: (builder) =>
        builder
          .overrideProvider(DatabaseHealthIndicator)
          .useValue({ isHealthy: () => databaseResult() })
          .overrideProvider(RedisHealthIndicator)
          .useValue({ isHealthy: () => redisResult() }),
    });
  });

  beforeEach(() => {
    databaseResult.mockResolvedValue(databaseUp);
    redisResult.mockResolvedValue(redisUp);
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns 200 with both dependencies up', async () => {
    const response = await request(app.getHttpServer()).get(HEALTH_PATH);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'ok',
      info: { database: { status: 'up' }, redis: { status: 'up' } },
    });
  });

  it('returns 503 when Redis is down', async () => {
    redisResult.mockResolvedValue(redisDown);

    const response = await request(app.getHttpServer()).get(HEALTH_PATH);

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({
      status: 'error',
      error: { redis: { status: 'down' } },
    });
  });

  it('returns 503 with only the generic message when the database is down', async () => {
    databaseResult.mockResolvedValue(databaseDown);

    const response = await request(app.getHttpServer()).get(HEALTH_PATH);

    expect(response.status).toBe(503);
    expect(response.body.error).toEqual({
      database: { status: 'down', message: DATABASE_DOWN_MESSAGE },
    });
  });

  it('returns 404 for the unversioned path', async () => {
    const response = await request(app.getHttpServer()).get(
      `/${API_PREFIX}/${HEALTH_ROUTE}`,
    );

    expect(response.status).toBe(404);
  });
});
