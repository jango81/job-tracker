import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Redis } from 'ioredis';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AUTH_ROUTE } from '@/auth/auth.constants.js';
import { Session } from '@/auth/entities/session.entity.js';
import {
  API_PREFIX,
  API_VERSION,
  HEALTH_LIVE_PATH,
  HEALTH_PATH,
  ORIGIN_SECRET_HEADER,
  REDIS_CLIENT,
  REQUEST_ID_HEADER,
} from '@/common/constants.js';
import { LOGIN_THROTTLE } from '@/throttling/throttling.constants.js';
import { createTestApp } from './utils/create-test-app.js';
import { TestInfrastructure } from './utils/test-infrastructure.js';

/** Secret the trusted proxy would send; long enough for the env rules. */
const ORIGIN_SECRET = 'origin-secret-for-e2e-tests-0123456789';
const WRONG_ORIGIN_SECRET = 'origin-secret-for-e2e-tests-9876543210';
/** Client addresses that the proxy reports in `X-Forwarded-For`. */
const FORWARDED_CLIENT = '203.0.113.10';
const OTHER_FORWARDED_CLIENT = '198.51.100.20';
/** Loopback socket address of the supertest connection, as Express reports it. */
const SOCKET_CLIENT_PATTERN = /127\.0\.0\.1$/;

const AUTH_PATH = `/${API_PREFIX}/v${API_VERSION}/${AUTH_ROUTE}`;
const LOGIN_PATH = `${AUTH_PATH}/login`;
const REGISTER_PATH = `${AUTH_PATH}/register`;
const UNKNOWN_ROUTE_PATH = `/${API_PREFIX}/v${API_VERSION}/unknown-route`;
const FORBIDDEN_TYPE = 'https://job-tracker.example/errors/forbidden';
const FORWARDED_FOR_HEADER = 'X-Forwarded-For';
const LOGIN_BODY = {
  email: 'nobody@example.com',
  password: 'correct horse battery staple',
};
const REGISTER_BODY = {
  email: 'jane.doe@example.com',
  password: 'correct horse battery staple',
};

/**
 * Paths that must not pass without the secret. Near misses of the liveness path: a
 * suffix, a prefix, an encoded letter and a different case. Express matches routes
 * case-insensitively, so the case variant reaches the same handler only with the secret.
 */
const NEAR_MISS_PATHS = [
  `${HEALTH_LIVE_PATH}/`,
  `${HEALTH_LIVE_PATH}/extra`,
  `${HEALTH_PATH}/liv`,
  `${HEALTH_PATH}/%6Cive`,
  `${HEALTH_PATH}/LIVE`,
];

describe('origin secret check (e2e)', () => {
  let app: NestExpressApplication;
  let infrastructure: TestInfrastructure;
  let redis: Redis;

  beforeAll(async () => {
    app = await createTestApp({ originSecret: ORIGIN_SECRET });
    infrastructure = new TestInfrastructure(app);
    redis = app.get<Redis>(REDIS_CLIENT);
  });

  beforeEach(async () => {
    await infrastructure.reset();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('rejected requests', () => {
    it('answers a request without the secret with 403 and the forbidden problem, with the request id', async () => {
      const response = await request(app.getHttpServer()).get(HEALTH_PATH);

      expect(response.status).toBe(403);
      expect(response.headers['content-type']).toMatch(
        /application\/problem\+json/,
      );
      expect(response.body).toMatchObject({
        type: FORBIDDEN_TYPE,
        status: 403,
        instance: HEALTH_PATH,
        requestId: response.headers[REQUEST_ID_HEADER.toLowerCase()],
      });
    });

    it('sets no-store on the 403 of a request without the secret', async () => {
      const response = await request(app.getHttpServer()).get(HEALTH_PATH);

      expect(response.status).toBe(403);
      expect(response.headers['cache-control']).toBe('no-store');
    });

    it('writes no rate-limit counter for a request without the secret', async () => {
      await request(app.getHttpServer()).get(HEALTH_PATH);

      expect(await redis.keys('*')).toEqual([]);
    });

    it('answers a wrong secret with 403 and writes no rate-limit counter', async () => {
      const response = await request(app.getHttpServer())
        .get(HEALTH_PATH)
        .set(ORIGIN_SECRET_HEADER, WRONG_ORIGIN_SECRET);

      expect(response.status).toBe(403);
      expect(await redis.keys('*')).toEqual([]);
    });

    it('answers a repeated secret header, joined the way Node joins it, with 403', async () => {
      const response = await request(app.getHttpServer())
        .get(HEALTH_PATH)
        .set(ORIGIN_SECRET_HEADER, `${ORIGIN_SECRET}, ${ORIGIN_SECRET}`);

      expect(response.status).toBe(403);
    });

    it('protects an unknown route, so it answers 403 instead of 404 without the secret', async () => {
      const response = await request(app.getHttpServer()).get(
        UNKNOWN_ROUTE_PATH,
      );

      expect(response.status).toBe(403);
    });

    it.each(NEAR_MISS_PATHS)(
      'rejects %s without the secret, because only the exact liveness path is exempt',
      async (path) => {
        const response = await request(app.getHttpServer()).get(path);

        expect(response.status).toBe(403);
      },
    );
  });

  describe('accepted requests', () => {
    it('lets a request with the correct secret through to the health report', async () => {
      const response = await request(app.getHttpServer())
        .get(HEALTH_PATH)
        .set(ORIGIN_SECRET_HEADER, ORIGIN_SECRET);

      expect(response.status).toBe(200);
    });

    it('serves the liveness path without the secret', async () => {
      const response = await request(app.getHttpServer()).get(HEALTH_LIVE_PATH);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'ok' });
    });

    it('serves the liveness path without the secret when the query string is present', async () => {
      const response = await request(app.getHttpServer()).get(
        `${HEALTH_LIVE_PATH}?probe=render`,
      );

      expect(response.status).toBe(200);
    });
  });

  describe('client IP behind the proxy', () => {
    it('gives two forwarded clients separate login limits', async () => {
      for (let attempt = 0; attempt < LOGIN_THROTTLE.limit; attempt += 1) {
        await login(FORWARDED_CLIENT);
      }

      const blocked = await login(FORWARDED_CLIENT);
      const other = await login(OTHER_FORWARDED_CLIENT);

      expect(blocked.status).toBe(429);
      expect(other.status).toBe(401);
    });

    it('stores the forwarded client IP with the new session', async () => {
      const response = await register(FORWARDED_CLIENT);

      expect(response.status).toBe(201);
      const sessions = await app.get(DataSource).getRepository(Session).find();
      expect(sessions).toHaveLength(1);
      expect(sessions[0].ip).toBe(FORWARDED_CLIENT);
    });
  });

  /** Sends a login through the proxy: with the secret and the given forwarded client. */
  function login(forwardedFor: string): request.Test {
    return request(app.getHttpServer())
      .post(LOGIN_PATH)
      .set(ORIGIN_SECRET_HEADER, ORIGIN_SECRET)
      .set(FORWARDED_FOR_HEADER, forwardedFor)
      .send(LOGIN_BODY);
  }

  /** Sends a registration through the proxy with the given forwarded client. */
  function register(forwardedFor: string): request.Test {
    return request(app.getHttpServer())
      .post(REGISTER_PATH)
      .set(ORIGIN_SECRET_HEADER, ORIGIN_SECRET)
      .set(FORWARDED_FOR_HEADER, forwardedFor)
      .send(REGISTER_BODY);
  }
});

describe('without ORIGIN_SECRET (e2e)', () => {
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

  it('serves requests without any secret header', async () => {
    const response = await request(app.getHttpServer()).get(HEALTH_PATH);

    expect(response.status).toBe(200);
  });

  it('ignores X-Forwarded-For, so every caller shares the socket address limit', async () => {
    for (let attempt = 0; attempt < LOGIN_THROTTLE.limit; attempt += 1) {
      await login(FORWARDED_CLIENT);
    }

    const other = await login(OTHER_FORWARDED_CLIENT);

    expect(other.status).toBe(429);
  });

  it('stores the socket address, not the forwarded one, with the session', async () => {
    const response = await register(FORWARDED_CLIENT);

    expect(response.status).toBe(201);
    const sessions = await app.get(DataSource).getRepository(Session).find();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].ip).not.toBe(FORWARDED_CLIENT);
    expect(sessions[0].ip).toMatch(SOCKET_CLIENT_PATTERN);
  });

  /** Sends a login with the given forwarded header, which must be ignored here. */
  function login(forwardedFor: string): request.Test {
    return request(app.getHttpServer())
      .post(LOGIN_PATH)
      .set(FORWARDED_FOR_HEADER, forwardedFor)
      .send(LOGIN_BODY);
  }

  /** Sends a registration with the given forwarded header, which must be ignored here. */
  function register(forwardedFor: string): request.Test {
    return request(app.getHttpServer())
      .post(REGISTER_PATH)
      .set(FORWARDED_FOR_HEADER, forwardedFor)
      .send(REGISTER_BODY);
  }
});
