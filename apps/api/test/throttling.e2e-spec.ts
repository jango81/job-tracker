import { Controller, Get } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Redis } from 'ioredis';
import request from 'supertest';
import { API_PREFIX, API_VERSION, REDIS_CLIENT } from '@/common/constants.js';
import { createTestApp } from './utils/create-test-app.js';
import { TestInfrastructure } from './utils/test-infrastructure.js';
import { Public } from '@/common/decorators/public.decorator.js';

const FIXTURE_ROUTE = 'test-fixtures/throttling';
const BASE_PATH = `/${API_PREFIX}/v${API_VERSION}/${FIXTURE_ROUTE}`;
const PROTECTED_FIXTURE_ROUTE = 'test-fixtures/throttling-protected';
const PROTECTED_PATH = `/${API_PREFIX}/v${API_VERSION}/${PROTECTED_FIXTURE_ROUTE}`;
/** Window of the strict fixture route, in milliseconds. */
const STRICT_TTL_MS = 60_000;
/** The block lasts one full window, so the client must wait 60 seconds. */
const STRICT_RETRY_AFTER_SECONDS = 60;
/** Hit counters of the default throttler, as the Redis storage names them. */
const HIT_KEY_PATTERN = '*:default}:hits';

/** Fixture routes: one with the global default limit, one allowing a single request. */
@Public()
@Controller({ path: FIXTURE_ROUTE, version: API_VERSION })
class ThrottlingFixtureController {
  @Get('default')
  defaultLimit(): { ok: true } {
    return { ok: true };
  }

  @Get('strict')
  @Throttle({ default: { limit: 1, ttl: STRICT_TTL_MS } })
  strictLimit(): { ok: true } {
    return { ok: true };
  }
}

/**
 * A route that requires authentication and allows a single request per window. With
 * rate limiting before authentication, unauthenticated requests still count.
 */
@Controller({ path: PROTECTED_FIXTURE_ROUTE, version: API_VERSION })
class ProtectedThrottlingFixtureController {
  @Get('strict')
  @Throttle({ default: { limit: 1, ttl: STRICT_TTL_MS } })
  strictLimit(): { ok: true } {
    return { ok: true };
  }
}

describe('rate limiting (e2e)', () => {
  let app: NestExpressApplication;
  let infrastructure: TestInfrastructure;
  let redis: Redis;

  beforeAll(async () => {
    app = await createTestApp({
      controllers: [
        ThrottlingFixtureController,
        ProtectedThrottlingFixtureController,
      ],
    });
    infrastructure = new TestInfrastructure(app);
    redis = app.get<Redis>(REDIS_CLIENT);
  });

  beforeEach(async () => {
    await infrastructure.reset();
  });

  afterAll(async () => {
    await app.close();
  });

  it('lets a request under the limit through with the default limit header', async () => {
    const response = await request(app.getHttpServer()).get(
      `${BASE_PATH}/default`,
    );

    expect(response.status).toBe(200);
    expect(response.headers['x-ratelimit-limit']).toBe('100');
  });

  it('stores the request counter in the Redis test database', async () => {
    await request(app.getHttpServer()).get(`${BASE_PATH}/default`);

    expect(await redis.keys(HIT_KEY_PATTERN)).toHaveLength(1);
  });

  it('rejects a request over the limit with a rate-limited problem and Retry-After', async () => {
    await request(app.getHttpServer()).get(`${BASE_PATH}/strict`);

    const response = await request(app.getHttpServer()).get(
      `${BASE_PATH}/strict`,
    );

    expect(response.status).toBe(429);
    expect(response.headers['content-type']).toMatch(
      /application\/problem\+json/,
    );
    expect(response.headers['retry-after']).toBe('60');
    expect(response.body).toMatchObject({
      type: 'https://job-tracker.example/errors/rate-limited',
      status: 429,
      retryAfterSeconds: STRICT_RETRY_AFTER_SECONDS,
    });
  });

  it('rate limits a protected route before authentication, so the request over the limit gets 429 instead of 401', async () => {
    await request(app.getHttpServer()).get(`${PROTECTED_PATH}/strict`);

    const response = await request(app.getHttpServer()).get(
      `${PROTECTED_PATH}/strict`,
    );

    expect(response.status).toBe(429);
    expect(response.body.type).toBe(
      'https://job-tracker.example/errors/rate-limited',
    );
  });
});
