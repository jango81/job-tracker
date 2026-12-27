import type { NestExpressApplication } from '@nestjs/platform-express';
import type { HealthIndicatorResult } from '@nestjs/terminus';
import request from 'supertest';
import {
  API_PREFIX,
  DATABASE_DOWN_MESSAGE,
  HEALTH_LIVE_PATH,
  HEALTH_PATH,
  HEALTH_ROUTE,
  REDIS_DOWN_MESSAGE,
} from '@/common/constants.js';
import { DatabaseHealthIndicator } from '@/health/database.health.js';
import { RedisHealthIndicator } from '@/health/redis.health.js';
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

  it('does not expose host or port in the failing report', async () => {
    databaseResult.mockResolvedValue(databaseDown);

    const response = await request(app.getHttpServer()).get(HEALTH_PATH);

    expect(response.text).not.toMatch(/localhost|5432|6379/);
  });

  it('returns the Terminus report for a path with a trailing slash', async () => {
    redisResult.mockResolvedValue(redisDown);

    const response = await request(app.getHttpServer()).get(`${HEALTH_PATH}/`);

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({ status: 'error' });
  });

  it('returns a problem document when an indicator throws an unexpected error', async () => {
    databaseResult.mockRejectedValue(new Error('driver exploded'));

    const response = await request(app.getHttpServer()).get(HEALTH_PATH);

    expect(response.status).toBe(500);
    expect(response.headers['content-type']).toMatch(
      /application\/problem\+json/,
    );
    expect(response.text).not.toContain('driver exploded');
  });

  it('returns a problem document for a method the health route does not serve', async () => {
    const response = await request(app.getHttpServer()).post(HEALTH_PATH);

    expect(response.status).toBe(404);
    expect(response.headers['content-type']).toMatch(
      /application\/problem\+json/,
    );
  });

  it('returns 404 for the unversioned path', async () => {
    const response = await request(app.getHttpServer()).get(
      `/${API_PREFIX}/${HEALTH_ROUTE}`,
    );

    expect(response.status).toBe(404);
  });

  describe('GET /api/v1/health/live', () => {
    it('returns 200 with exactly { status: "ok" } and no access token', async () => {
      const response = await request(app.getHttpServer()).get(HEALTH_LIVE_PATH);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'ok' });
    });

    it('returns 200 while both dependencies are down, without calling either indicator', async () => {
      databaseResult.mockClear();
      redisResult.mockClear();
      databaseResult.mockResolvedValue(databaseDown);
      redisResult.mockResolvedValue(redisDown);

      const response = await request(app.getHttpServer()).get(HEALTH_LIVE_PATH);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'ok' });
      expect(databaseResult).not.toHaveBeenCalled();
      expect(redisResult).not.toHaveBeenCalled();
    });
  });
});
