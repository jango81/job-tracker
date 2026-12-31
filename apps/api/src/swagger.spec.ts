import { Controller, Get, type INestApplication } from '@nestjs/common';
import { ApiOkResponse } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { SWAGGER_PATH } from '@/common/constants.js';
import { Environment } from '@/common/enums/environment.enum.js';
import { CreateApplicationDto } from './applications/dto/create-application.dto.js';
import { UpdateApplicationDto } from './applications/dto/update-application.dto.js';
import { authorizeFromTokenResponse, setupSwagger } from './swagger.js';
import { VacancyExtractionResponseDto } from './vacancy-extraction/dto/vacancy-extraction-response.dto.js';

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

/** Controller whose only job is to publish the application schemas in the document. */
@Controller('schema-probe')
class SchemaProbeController {
  @Get()
  @ApiOkResponse({ type: CreateApplicationDto })
  probe(): string {
    return 'probe';
  }

  @Get('update')
  @ApiOkResponse({ type: UpdateApplicationDto })
  probeUpdate(): string {
    return 'probe';
  }

  @Get('extract')
  @ApiOkResponse({ type: VacancyExtractionResponseDto })
  probeExtract(): string {
    return 'probe';
  }
}

/** Creates an initialized app with Swagger configured for the given environment. */
async function createApp(nodeEnv: Environment): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    controllers: [PingController, SchemaProbeController],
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

    it('serves Swagger UI settings that keep and fill in the access token', async () => {
      const response = await request(app.getHttpServer()).get(
        `${DOCS_PATH}/swagger-ui-init.js`,
      );

      expect(response.status).toBe(200);
      expect(response.text).toContain('"persistAuthorization": true');
      expect(response.text).toContain('preauthorizeApiKey');
    });

    it('declares the bearer access token and the refresh token cookie', async () => {
      const response = await request(app.getHttpServer()).get(DOCS_JSON_PATH);

      expect(response.body.components.securitySchemes).toEqual({
        bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        refresh_token: { type: 'apiKey', in: 'cookie', name: 'refresh_token' },
      });
    });

    it('publishes the application length limits in the create schema', async () => {
      const response = await request(app.getHttpServer()).get(DOCS_JSON_PATH);

      const properties =
        response.body.components.schemas.CreateApplicationDto.properties;
      expect(properties.company).toMatchObject({
        minLength: 1,
        maxLength: 200,
      });
      expect(properties.role).toMatchObject({ minLength: 1, maxLength: 200 });
      expect(properties.vacancyUrl).toMatchObject({ maxLength: 2048 });
      expect(properties.nextStepLabel).toMatchObject({
        minLength: 1,
        maxLength: 200,
      });
      expect(properties.notes).toMatchObject({ maxLength: 10000 });
    });

    it('publishes logoKey as a nullable 64 hex string in the create schema', async () => {
      const response = await request(app.getHttpServer()).get(DOCS_JSON_PATH);

      expect(
        response.body.components.schemas.CreateApplicationDto.properties
          .logoKey,
      ).toMatchObject({
        type: 'string',
        pattern: '^[0-9a-f]{64}$',
        minLength: 64,
        maxLength: 64,
        nullable: true,
      });
    });

    it('publishes logoKey as a nullable 64 hex string in the extract response schema', async () => {
      const response = await request(app.getHttpServer()).get(DOCS_JSON_PATH);

      expect(
        response.body.components.schemas.VacancyExtractionResponseDto.properties
          .logoKey,
      ).toMatchObject({
        type: 'string',
        pattern: '^[0-9a-f]{64}$',
        minLength: 64,
        maxLength: 64,
        nullable: true,
      });
    });

    it('publishes logoKey as null-only in the update schema', async () => {
      const response = await request(app.getHttpServer()).get(DOCS_JSON_PATH);

      expect(
        response.body.components.schemas.UpdateApplicationDto.properties
          .logoKey,
      ).toMatchObject({ type: 'string', nullable: true, enum: [null] });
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

describe('authorizeFromTokenResponse', () => {
  const preauthorizeApiKey = vi.fn();

  beforeEach(() => {
    preauthorizeApiKey.mockReset();
    vi.stubGlobal('ui', { preauthorizeApiKey });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(['register', 'login', 'refresh'])(
    'authorizes with the access token returned by %s',
    (endpoint) => {
      authorizeFromTokenResponse({
        url: `http://localhost:3000/api/v1/auth/${endpoint}`,
        ok: true,
        body: { accessToken: 'jwt-token' },
      });

      expect(preauthorizeApiKey).toHaveBeenCalledExactlyOnceWith(
        'bearer',
        'jwt-token',
      );
    },
  );

  it('returns the response unchanged', () => {
    const response = {
      url: 'http://localhost:3000/api/v1/auth/login',
      ok: true,
      body: { accessToken: 'jwt-token' },
    };

    expect(authorizeFromTokenResponse(response)).toBe(response);
  });

  it('ignores other endpoints', () => {
    authorizeFromTokenResponse({
      url: 'http://localhost:3000/api/v1/applications',
      ok: true,
      body: { accessToken: 'jwt-token' },
    });

    expect(preauthorizeApiKey).not.toHaveBeenCalled();
  });

  it('ignores failed responses', () => {
    authorizeFromTokenResponse({
      url: 'http://localhost:3000/api/v1/auth/login',
      ok: false,
      body: { accessToken: 'jwt-token' },
    });

    expect(preauthorizeApiKey).not.toHaveBeenCalled();
  });

  it('ignores responses without an access token', () => {
    authorizeFromTokenResponse({
      url: 'http://localhost:3000/api/v1/auth/login',
      ok: true,
      body: {},
    });
    authorizeFromTokenResponse({
      url: 'http://localhost:3000/api/v1/auth/login',
      ok: true,
    });

    expect(preauthorizeApiKey).not.toHaveBeenCalled();
  });
});
