import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AUTH_ROUTE } from '@/auth/auth.constants.js';
import { Session } from '@/auth/entities/session.entity.js';
import { API_PREFIX, API_VERSION, HEALTH_PATH } from '@/common/constants.js';
import { LOGIN_THROTTLE } from '@/throttling/throttling.constants.js';
import { createTestApp } from './utils/create-test-app.js';
import { TestInfrastructure } from './utils/test-infrastructure.js';

/**
 * This suite runs with the shipped blank `ORIGIN_SECRET` (set in `vitest.config.e2e.ts`,
 * like `.env.example`). The check must be off: direct requests pass, and `X-Forwarded-For`
 * is ignored for the rate limit and the stored session IP.
 */

const AUTH_PATH = `/${API_PREFIX}/v${API_VERSION}/${AUTH_ROUTE}`;
const LOGIN_PATH = `${AUTH_PATH}/login`;
const REGISTER_PATH = `${AUTH_PATH}/register`;
const FORWARDED_FOR_HEADER = 'X-Forwarded-For';
const FORWARDED_CLIENT = '203.0.113.10';
const OTHER_FORWARDED_CLIENT = '198.51.100.20';
/** Loopback socket address of the supertest connection, as Express reports it. */
const SOCKET_CLIENT_PATTERN = /127\.0\.0\.1$/;
const LOGIN_BODY = {
  email: 'nobody@example.com',
  password: 'correct horse battery staple',
};
const REGISTER_BODY = {
  email: 'jane.doe@example.com',
  password: 'correct horse battery staple',
};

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
