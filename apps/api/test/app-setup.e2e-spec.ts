import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Type } from 'class-transformer';
import { IsInt } from 'class-validator';
import request from 'supertest';
import { AUTH_ROUTE } from '@/auth/auth.constants.js';
import {
  API_PREFIX,
  API_VERSION,
  HEALTH_LIVE_PATH,
  HEALTH_PATH,
  REQUEST_ID_HEADER,
  SWAGGER_PATH,
} from '@/common/constants.js';
import { createTestApp } from './utils/create-test-app.js';
import { registerUser, TEST_USER_PASSWORD } from './utils/test-users.js';
import { TestInfrastructure } from './utils/test-infrastructure.js';
import { Public } from '@/common/decorators/public.decorator.js';

const FIXTURE_ROUTE = 'test-fixtures';
const ECHO_PATH = `/${API_PREFIX}/v${API_VERSION}/${FIXTURE_ROUTE}/echo`;
const ALLOWED_ORIGIN = 'http://allowed.test';
const FOREIGN_ORIGIN = 'http://evil.test';
const CLIENT_REQUEST_ID = 'client-request-42';
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
/** A JSON body of about twice BODY_SIZE_LIMIT, so the parser must reject it. */
const OVERSIZED_BODY = { payload: 'x'.repeat(200 * 1024) };

/** Fixture DTO: one numeric field, converted from strings by class-transformer. */
class EchoDto {
  /** A number that may arrive as a string. */
  @Type(() => Number)
  @IsInt()
  count: number;
}

/** Fixture endpoint that reflects the validated body and the runtime type of `count`. */
@Public()
@Controller({ path: FIXTURE_ROUTE, version: API_VERSION })
class EchoController {
  @Post('echo')
  @HttpCode(200)
  echo(@Body() dto: EchoDto): { count: number; type: string } {
    return { count: dto.count, type: typeof dto.count };
  }
}

describe('HTTP pipeline (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp({ controllers: [EchoController] });
  });

  afterAll(async () => {
    await app.close();
  });

  describe('request id', () => {
    it('generates a UUID when the caller sends none', async () => {
      const response = await request(app.getHttpServer()).get(HEALTH_PATH);

      expect(response.headers['x-request-id']).toMatch(UUID_PATTERN);
    });

    it('echoes a valid caller-supplied id', async () => {
      const response = await request(app.getHttpServer())
        .get(HEALTH_PATH)
        .set(REQUEST_ID_HEADER, CLIENT_REQUEST_ID);

      expect(response.headers['x-request-id']).toBe(CLIENT_REQUEST_ID);
    });

    it('replaces an invalid caller-supplied id', async () => {
      const response = await request(app.getHttpServer())
        .get(HEALTH_PATH)
        .set(REQUEST_ID_HEADER, 'bad id with spaces');

      expect(response.headers['x-request-id']).toMatch(UUID_PATTERN);
    });
  });

  describe('security headers', () => {
    it('sets helmet headers and hides x-powered-by', async () => {
      const response = await request(app.getHttpServer()).get(HEALTH_PATH);

      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['x-powered-by']).toBeUndefined();
    });
  });

  describe('CORS', () => {
    it('allows a preflight from the configured origin and exposes X-Request-Id', async () => {
      const response = await request(app.getHttpServer())
        .options(HEALTH_PATH)
        .set('Origin', ALLOWED_ORIGIN)
        .set('Access-Control-Request-Method', 'GET');

      expect(response.headers['access-control-allow-origin']).toBe(
        ALLOWED_ORIGIN,
      );
      expect(response.headers['access-control-allow-credentials']).toBe('true');
      expect(response.headers['access-control-expose-headers']).toBe(
        REQUEST_ID_HEADER,
      );
    });

    it('does not allow a preflight from a foreign origin', async () => {
      const response = await request(app.getHttpServer())
        .options(HEALTH_PATH)
        .set('Origin', FOREIGN_ORIGIN)
        .set('Access-Control-Request-Method', 'GET');

      expect(response.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('body size limit', () => {
    it('rejects a JSON body over the limit with 413 and keeps the request id', async () => {
      const response = await request(app.getHttpServer())
        .post(ECHO_PATH)
        .send(OVERSIZED_BODY);

      expect(response.status).toBe(413);
      expect(response.headers['x-request-id']).toMatch(UUID_PATTERN);
    });
  });

  describe('body parsing', () => {
    it('does not parse urlencoded bodies', async () => {
      const response = await request(app.getHttpServer())
        .post(ECHO_PATH)
        .type('form')
        .send('count=5');

      expect(response.status).toBe(400);
    });
  });

  describe('validation', () => {
    it('rejects an unknown property with 400', async () => {
      const response = await request(app.getHttpServer())
        .post(ECHO_PATH)
        .send({ count: 1, userId: 'injected' });

      expect(response.status).toBe(400);
    });

    it('converts a numeric string to a number', async () => {
      const response = await request(app.getHttpServer())
        .post(ECHO_PATH)
        .send({ count: '5' });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ count: 5, type: 'number' });
    });
  });

  describe('Cache-Control', () => {
    const NO_STORE = 'no-store';
    /** Value Terminus writes on the health report, which still contains `no-store`. */
    const TERMINUS_CACHE_CONTROL = 'no-cache, no-store, must-revalidate';
    const AUTH_PATH = `/${API_PREFIX}/v${API_VERSION}/${AUTH_ROUTE}`;
    const ME_PATH = `${AUTH_PATH}/me`;
    const UNKNOWN_PATH = `/${API_PREFIX}/v${API_VERSION}/unknown-route`;

    beforeEach(async () => {
      await new TestInfrastructure(app).reset();
    });

    it('sets no-store on a successful authenticated response', async () => {
      const user = await registerUser(app, 'cache.me@example.com');

      const response = await request(app.getHttpServer())
        .get(ME_PATH)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe(NO_STORE);
    });

    it('sets no-store on a successful login response', async () => {
      const email = 'cache.login@example.com';
      await registerUser(app, email);

      const response = await request(app.getHttpServer())
        .post(`${AUTH_PATH}/login`)
        .send({ email, password: TEST_USER_PASSWORD });

      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe(NO_STORE);
    });

    // Terminus sets its own Cache-Control on the health report. Its value still forbids
    // storing (it contains no-store), so the report keeps it instead of ours.
    it.each([
      {
        label: 'a 401 without a token',
        path: ME_PATH,
        status: 401,
        cacheControl: NO_STORE,
      },
      {
        label: 'a 404 for an unknown route',
        path: UNKNOWN_PATH,
        status: 404,
        cacheControl: NO_STORE,
      },
      {
        label: 'the health report',
        path: HEALTH_PATH,
        status: 200,
        cacheControl: TERMINUS_CACHE_CONTROL,
      },
      {
        label: 'the liveness route',
        path: HEALTH_LIVE_PATH,
        status: 200,
        cacheControl: NO_STORE,
      },
    ])(
      'sets Cache-Control $cacheControl on $label',
      async ({ path, status, cacheControl }) => {
        const response = await request(app.getHttpServer()).get(path);

        expect(response.status).toBe(status);
        expect(response.headers['cache-control']).toBe(cacheControl);
      },
    );
  });

  describe('OpenAPI', () => {
    it.each([`/${SWAGGER_PATH}`, `/${SWAGGER_PATH}-json`])(
      'does not serve %s outside development',
      async (path) => {
        const response = await request(app.getHttpServer()).get(path);

        expect(response.status).toBe(404);
      },
    );
  });
});
