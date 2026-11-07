import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { SWAGGER_PATH } from '@/common/constants.js';
import { Environment } from '@/common/enums/environment.enum.js';
import { setupSwagger } from './swagger.js';

const DOCS_PATH = `/${SWAGGER_PATH}`;
const DOCS_JSON_PATH = `/${SWAGGER_PATH}-json`;

/** Minimal controller so the generated document has something to describe. */
@Controller('ping')
class PingController {
  @Get()
  ping(): string {
    return 'pong';
  }
}

/** Creates an initialized app with Swagger configured for the given environment. */
async function createApp(nodeEnv: Environment): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    controllers: [PingController],
  }).compile();
  const app = moduleRef.createNestApplication();
  setupSwagger(app, nodeEnv);
  await app.init();
  return app;
}

describe('setupSwagger', () => {
  let app: INestApplication;

  afterEach(async () => {
    await app.close();
  });

  describe('in development', () => {
    beforeEach(async () => {
      app = await createApp(Environment.DEVELOPMENT);
    });

    it('serves Swagger UI', async () => {
      const response = await request(app.getHttpServer()).get(DOCS_PATH);

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/text\/html/);
    });

    it('serves the OpenAPI document', async () => {
      const response = await request(app.getHttpServer()).get(DOCS_JSON_PATH);

      expect(response.status).toBe(200);
      expect(response.body.paths).toHaveProperty(['/ping']);
    });

    it('declares the bearer access token and the refresh token cookie', async () => {
      const response = await request(app.getHttpServer()).get(DOCS_JSON_PATH);

      expect(response.body.components.securitySchemes).toEqual({
        bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        refresh_token: { type: 'apiKey', in: 'cookie', name: 'refresh_token' },
      });
    });
  });

  describe.each([Environment.PRODUCTION, Environment.TEST])(
    'in %s',
    (nodeEnv) => {
      beforeEach(async () => {
        app = await createApp(nodeEnv);
      });

      it('does not register Swagger UI', async () => {
        const response = await request(app.getHttpServer()).get(DOCS_PATH);

        expect(response.status).toBe(404);
      });

      it('does not register the OpenAPI document', async () => {
        const response = await request(app.getHttpServer()).get(DOCS_JSON_PATH);

        expect(response.status).toBe(404);
      });
    },
  );
});
