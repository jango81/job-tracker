import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Type } from 'class-transformer';
import { IsInt } from 'class-validator';
import request from 'supertest';
import {
  API_PREFIX,
  API_VERSION,
  HEALTH_PATH,
  REQUEST_ID_HEADER,
  SWAGGER_PATH,
} from '../src/common/constants.js';
import { createTestApp } from './utils/create-test-app.js';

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

  describe('OpenAPI', () => {
    it('serves Swagger UI at /api/docs', async () => {
      const response = await request(app.getHttpServer()).get(
        `/${SWAGGER_PATH}`,
      );

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/text\/html/);
    });

    it('lists the versioned health endpoint in the JSON document', async () => {
      const response = await request(app.getHttpServer()).get(
        `/${SWAGGER_PATH}-json`,
      );

      expect(response.status).toBe(200);
      expect(response.body.paths).toHaveProperty([HEALTH_PATH]);
    });
  });
});
