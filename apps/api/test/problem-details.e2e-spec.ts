import {
  Body,
  type CanActivate,
  Controller,
  Get,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { IsInt, IsString } from 'class-validator';
import request from 'supertest';
import {
  API_PREFIX,
  API_VERSION,
  REQUEST_ID_HEADER,
} from '@/common/constants.js';
import { APPLICATIONS_ROUTE } from '@/applications/applications.constants.js';
import { Public } from '@/common/decorators/public.decorator.js';
import { createTestApp } from './utils/create-test-app.js';
import { registerUser } from './utils/test-users.js';
import { TestInfrastructure } from './utils/test-infrastructure.js';

const FIXTURE_ROUTE = 'problem-fixtures';
const FIXTURE_PATH = `/${API_PREFIX}/v${API_VERSION}/${FIXTURE_ROUTE}`;
const TYPE_BASE_URL = 'https://job-tracker.example/errors';
const PROBLEM_CONTENT_TYPE = /^application\/problem\+json/;
const CLIENT_REQUEST_ID = 'client-request-42';
const UNKNOWN_PATH = `/${API_PREFIX}/v${API_VERSION}/no-such-route`;
const INTERNAL_SECRET = 'db-password-hunter2';
const AUTH_PATH = `/${API_PREFIX}/v${API_VERSION}/auth`;
const CREDENTIALS = {
  email: 'jane.doe@example.com',
  password: 'correct horse battery staple',
};
/** Login attempts allowed per minute (LOGIN_THROTTLE); one more is rejected. */
const LOGIN_LIMIT = 5;
/** The login block lasts one full window of 60 seconds. */
const LOGIN_RETRY_AFTER_SECONDS = 60;
/** A JSON body of about twice BODY_SIZE_LIMIT, so the parser must reject it. */
const OVERSIZED_BODY = { payload: 'x'.repeat(200 * 1024) };
const APPLICATIONS_PATH = `/${API_PREFIX}/v${API_VERSION}/${APPLICATIONS_ROUTE}`;
/** A well-formed id that no application has. */
const MISSING_APPLICATION_ID = '00000000-0000-4000-8000-000000000001';

/**
 * Denies every request. No MVP route answers 403 (ownership gives 404), so a fixture
 * route uses this guard to make Nest raise `ForbiddenException`.
 */
class DenyAllGuard implements CanActivate {
  canActivate(): boolean {
    return false;
  }
}

/** Fixture DTO with two invalid-able fields and a value that must never be echoed. */
class CreateFixtureDto {
  @IsString()
  name: string;

  @IsInt()
  count: number;
}

/** Fixture endpoints that fail in controlled ways. */
@Public()
@Controller({ path: FIXTURE_ROUTE, version: API_VERSION })
class ProblemFixtureController {
  @Post()
  create(@Body() dto: CreateFixtureDto): CreateFixtureDto {
    return dto;
  }

  @Get('boom')
  boom(): never {
    throw new Error(`connection string postgres://user:${INTERNAL_SECRET}@db`);
  }

  @Get('forbidden')
  @UseGuards(DenyAllGuard)
  forbidden(): never {
    throw new Error('the guard must stop the request before the handler runs');
  }
}

describe('Problem details (e2e)', () => {
  let app: NestExpressApplication;
  let infrastructure: TestInfrastructure;

  beforeAll(async () => {
    app = await createTestApp({ controllers: [ProblemFixtureController] });
    infrastructure = new TestInfrastructure(app);
  });

  beforeEach(async () => {
    await infrastructure.reset();
  });

  /** Sends failing logins one after another, until the login limit is used up. */
  async function useUpLoginLimit(): Promise<void> {
    for (let attempt = 0; attempt < LOGIN_LIMIT; attempt += 1) {
      await request(app.getHttpServer())
        .post(`${AUTH_PATH}/login`)
        .send(CREDENTIALS);
    }
  }

  afterAll(async () => {
    await app.close();
  });

  describe('validation-error', () => {
    it('lists every invalid field and does not echo the rejected value', async () => {
      const response = await request(app.getHttpServer())
        .post(FIXTURE_PATH)
        .send({ name: 42, count: 'secret-value' });

      expect(response.status).toBe(400);
      expect(response.headers['content-type']).toMatch(PROBLEM_CONTENT_TYPE);
      expect(response.body).toMatchObject({
        type: `${TYPE_BASE_URL}/validation-error`,
        title: 'Request validation failed',
        status: 400,
        instance: FIXTURE_PATH,
      });
      expect(response.body.errors).toEqual([
        { pointer: '#/name', detail: 'name must be a string' },
        {
          pointer: '#/count',
          detail: 'count must be an integer number',
        },
      ]);
      expect(JSON.stringify(response.body)).not.toContain('secret-value');
    });

    it('returns validation-error for malformed JSON', async () => {
      const response = await request(app.getHttpServer())
        .post(FIXTURE_PATH)
        .set('Content-Type', 'application/json')
        .send('{"name": ');

      expect(response.status).toBe(400);
      expect(response.headers['content-type']).toMatch(PROBLEM_CONTENT_TYPE);
      expect(response.body.type).toBe(`${TYPE_BASE_URL}/validation-error`);
    });
  });

  describe('resource-not-found', () => {
    it('is returned for an unknown route, with the path as instance', async () => {
      const response = await request(app.getHttpServer()).get(
        `${UNKNOWN_PATH}?token=abc`,
      );

      expect(response.status).toBe(404);
      expect(response.headers['content-type']).toMatch(PROBLEM_CONTENT_TYPE);
      expect(response.body).toMatchObject({
        type: `${TYPE_BASE_URL}/resource-not-found`,
        title: 'Resource not found',
        status: 404,
        instance: UNKNOWN_PATH,
      });
    });
  });

  describe('application-not-found', () => {
    it('is returned for a missing application of an authenticated user', async () => {
      const { accessToken } = await registerUser(app, CREDENTIALS.email);
      const path = `${APPLICATIONS_PATH}/${MISSING_APPLICATION_ID}`;

      const response = await request(app.getHttpServer())
        .get(path)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(404);
      expect(response.headers['content-type']).toMatch(PROBLEM_CONTENT_TYPE);
      expect(response.body).toEqual({
        type: `${TYPE_BASE_URL}/application-not-found`,
        title: 'Application not found',
        status: 404,
        detail: 'No application with the given id exists.',
        instance: path,
        requestId: response.headers['x-request-id'],
      });
    });
  });

  describe('forbidden', () => {
    it('is returned when a guard denies the request', async () => {
      const response = await request(app.getHttpServer()).get(
        `${FIXTURE_PATH}/forbidden`,
      );

      expect(response.status).toBe(403);
      expect(response.headers['content-type']).toMatch(PROBLEM_CONTENT_TYPE);
      expect(response.body).toEqual({
        type: `${TYPE_BASE_URL}/forbidden`,
        title: 'Forbidden',
        status: 403,
        detail: 'You are not allowed to perform this action.',
        instance: `${FIXTURE_PATH}/forbidden`,
        requestId: response.headers['x-request-id'],
      });
    });
  });

  describe('unauthenticated', () => {
    it('is returned for a protected route without an access token', async () => {
      const response = await request(app.getHttpServer()).get(
        `${AUTH_PATH}/me`,
      );

      expect(response.status).toBe(401);
      expect(response.headers['content-type']).toMatch(PROBLEM_CONTENT_TYPE);
      expect(response.body).toMatchObject({
        type: `${TYPE_BASE_URL}/unauthenticated`,
        title: 'Authentication required',
        status: 401,
        detail: 'Authentication is required.',
        instance: `${AUTH_PATH}/me`,
      });
    });
  });

  describe('conflict', () => {
    it('is returned for a second registration of the same email, without echoing it', async () => {
      await request(app.getHttpServer())
        .post(`${AUTH_PATH}/register`)
        .send(CREDENTIALS);

      const response = await request(app.getHttpServer())
        .post(`${AUTH_PATH}/register`)
        .send(CREDENTIALS);

      expect(response.status).toBe(409);
      expect(response.headers['content-type']).toMatch(PROBLEM_CONTENT_TYPE);
      expect(response.body).toMatchObject({
        type: `${TYPE_BASE_URL}/conflict`,
        title: 'Conflict',
        status: 409,
        detail: 'The email address cannot be registered.',
        instance: `${AUTH_PATH}/register`,
      });
      expect(response.text).not.toContain(CREDENTIALS.email);
    });
  });

  describe('rate-limited', () => {
    it('is returned for one login over the limit, with a matching Retry-After header', async () => {
      await useUpLoginLimit();

      const response = await request(app.getHttpServer())
        .post(`${AUTH_PATH}/login`)
        .send(CREDENTIALS);

      expect(response.status).toBe(429);
      expect(response.headers['content-type']).toMatch(PROBLEM_CONTENT_TYPE);
      expect(response.body).toMatchObject({
        type: `${TYPE_BASE_URL}/rate-limited`,
        title: 'Too many requests',
        status: 429,
        instance: `${AUTH_PATH}/login`,
        retryAfterSeconds: LOGIN_RETRY_AFTER_SECONDS,
      });
      expect(response.headers['retry-after']).toBe('60');
    });
  });

  describe('payload-too-large', () => {
    it('is returned for a body over the size limit', async () => {
      const response = await request(app.getHttpServer())
        .post(FIXTURE_PATH)
        .send(OVERSIZED_BODY);

      expect(response.status).toBe(413);
      expect(response.headers['content-type']).toMatch(PROBLEM_CONTENT_TYPE);
      expect(response.body).toMatchObject({
        type: `${TYPE_BASE_URL}/payload-too-large`,
        status: 413,
        instance: FIXTURE_PATH,
      });
    });
  });

  describe('internal-error', () => {
    it('hides the exception message and stack from the response', async () => {
      const response = await request(app.getHttpServer()).get(
        `${FIXTURE_PATH}/boom`,
      );

      expect(response.status).toBe(500);
      expect(response.headers['content-type']).toMatch(PROBLEM_CONTENT_TYPE);
      expect(response.body).toEqual({
        type: `${TYPE_BASE_URL}/internal-error`,
        title: 'Internal server error',
        status: 500,
        detail: 'An unexpected error occurred.',
        instance: `${FIXTURE_PATH}/boom`,
        requestId: response.headers['x-request-id'],
      });
      expect(response.text).not.toContain(INTERNAL_SECRET);
      expect(response.body).not.toHaveProperty('stack');
    });
  });

  describe('requestId', () => {
    it('equals the X-Request-Id header supplied by the caller', async () => {
      const response = await request(app.getHttpServer())
        .get(UNKNOWN_PATH)
        .set(REQUEST_ID_HEADER, CLIENT_REQUEST_ID);

      expect(response.body.requestId).toBe(CLIENT_REQUEST_ID);
      expect(response.headers['x-request-id']).toBe(CLIENT_REQUEST_ID);
    });
  });
});
