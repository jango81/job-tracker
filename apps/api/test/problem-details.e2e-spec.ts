import { Body, Controller, Get, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { IsInt, IsString } from 'class-validator';
import request from 'supertest';
import {
  API_PREFIX,
  API_VERSION,
  REQUEST_ID_HEADER,
} from '@/common/constants.js';
import { createTestApp } from './utils/create-test-app.js';
import { Public } from '@/common/decorators/public.decorator.js';

const FIXTURE_ROUTE = 'problem-fixtures';
const FIXTURE_PATH = `/${API_PREFIX}/v${API_VERSION}/${FIXTURE_ROUTE}`;
const TYPE_BASE_URL = 'https://job-tracker.example/errors';
const PROBLEM_CONTENT_TYPE = /^application\/problem\+json/;
const CLIENT_REQUEST_ID = 'client-request-42';
const UNKNOWN_PATH = `/${API_PREFIX}/v${API_VERSION}/no-such-route`;
const INTERNAL_SECRET = 'db-password-hunter2';
/** A JSON body of about twice BODY_SIZE_LIMIT, so the parser must reject it. */
const OVERSIZED_BODY = { payload: 'x'.repeat(200 * 1024) };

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
}

describe('Problem details (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp({ controllers: [ProblemFixtureController] });
  });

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
