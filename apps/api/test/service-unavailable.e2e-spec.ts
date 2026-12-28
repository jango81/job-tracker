import type { NestExpressApplication } from '@nestjs/platform-express';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { API_PREFIX, API_VERSION } from '@/common/constants.js';
import { AuthService } from '@/auth/auth.service.js';
import { createTestApp } from './utils/create-test-app.js';
import { TestInfrastructure } from './utils/test-infrastructure.js';

const AUTH_PATH = `/${API_PREFIX}/v${API_VERSION}/auth`;
const LOGIN_PATH = `${AUTH_PATH}/login`;
const TYPE_BASE_URL = 'https://job-tracker.example/errors';
const PROBLEM_CONTENT_TYPE = /^application\/problem\+json/;
const CREDENTIALS = {
  email: 'jane.doe@example.com',
  password: 'correct horse battery staple',
};

const REDIS_ADDRESS = '10.0.0.2:6379';
/**
 * Message text of a Redis connection failure. Only the message is used: the test leaves
 * out the socket code on purpose (see the store test).
 */
const REDIS_ERROR_MESSAGE = `connect ECONNREFUSED ${REDIS_ADDRESS}`;
/** Connection failure of PostgreSQL, as the pg driver reports it. */
const DATABASE_ADDRESS = '10.0.0.3:5432';
const DATABASE_ERROR_MESSAGE = `connect ECONNREFUSED ${DATABASE_ADDRESS}`;

/** Default detail of `service-unavailable` (ERROR_DETAILS in the problem mapper). */
const SERVICE_UNAVAILABLE_DETAIL =
  'A required service is temporarily unavailable.';

/** Builds a socket error shaped like the one the pg driver throws. Used only by the database test. */
function connectionRefused(message: string): Error {
  return Object.assign(new Error(message), { code: 'ECONNREFUSED' });
}

/** The complete problem document a client gets for an unavailable dependency. */
function serviceUnavailableProblem(
  instance: string,
  requestId: string | undefined,
) {
  return {
    type: `${TYPE_BASE_URL}/service-unavailable`,
    title: 'Service unavailable',
    status: 503,
    detail: SERVICE_UNAVAILABLE_DETAIL,
    instance,
    requestId,
  };
}

describe('service-unavailable (e2e)', () => {
  let app: NestExpressApplication;
  let infrastructure: TestInfrastructure;
  let dataSource: DataSource;
  let throttlerStorage: ThrottlerStorage;
  let auth: AuthService;

  beforeAll(async () => {
    app = await createTestApp();
    infrastructure = new TestInfrastructure(app);
    dataSource = app.get(DataSource);
    throttlerStorage = app.get(ThrottlerStorage);
    auth = app.get(AuthService);
  });

  beforeEach(async () => {
    await infrastructure.reset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('when the rate limit store (Redis) fails', () => {
    it('answers 503 with a problem document and does not reach the login handler', async () => {
      // Arrange
      // A plain error without a socket code: only the guard can turn it into a 503 here,
      // because the problem mapper maps socket codes to service-unavailable on its own.
      vi.spyOn(throttlerStorage, 'increment').mockRejectedValue(
        new Error(REDIS_ERROR_MESSAGE),
      );
      const login = vi.spyOn(auth, 'login');

      // Act
      const response = await request(app.getHttpServer())
        .post(LOGIN_PATH)
        .send(CREDENTIALS);

      // Assert
      expect(response.status).toBe(503);
      expect(response.headers['content-type']).toMatch(PROBLEM_CONTENT_TYPE);
      expect(response.body).toEqual(
        serviceUnavailableProblem(LOGIN_PATH, response.headers['x-request-id']),
      );
      expect(response.text).not.toContain(REDIS_ERROR_MESSAGE);
      expect(response.text).not.toContain(REDIS_ADDRESS);
      expect(login).not.toHaveBeenCalled();
    });
  });

  describe('when the database is unreachable', () => {
    it('answers 503 with a problem document and no driver details', async () => {
      // Arrange
      // createQueryRunner creates a query runner; it does not open the connection. TypeORM
      // creates a query runner for the login's user lookup, so failing there simulates an
      // unreachable database.
      const createQueryRunner = vi
        .spyOn(dataSource, 'createQueryRunner')
        .mockImplementation(() => {
          throw connectionRefused(DATABASE_ERROR_MESSAGE);
        });

      // Act
      const response = await request(app.getHttpServer())
        .post(LOGIN_PATH)
        .send(CREDENTIALS);

      // Assert
      expect(createQueryRunner).toHaveBeenCalled();
      expect(response.status).toBe(503);
      expect(response.headers['content-type']).toMatch(PROBLEM_CONTENT_TYPE);
      expect(response.body).toEqual(
        serviceUnavailableProblem(LOGIN_PATH, response.headers['x-request-id']),
      );
      expect(response.text).not.toContain(DATABASE_ERROR_MESSAGE);
      expect(response.text).not.toContain(DATABASE_ADDRESS);
    });
  });
});
