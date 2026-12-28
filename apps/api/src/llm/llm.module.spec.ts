import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from '@/config/env.validation.js';
import { LlmClient } from './llm-client.js';
import { LlmModule } from './llm.module.js';

/**
 * Regression tests through the real `ConfigModule` and `validateEnv`. The factory reads the
 * validated values, so a blank key must reach the client as "not set", and a full
 * configuration as "configured".
 */

/** Every variable `validateEnv` requires; the rest has defaults. */
const REQUIRED_ENV: Record<string, string> = {
  NODE_ENV: 'development',
  POSTGRES_HOST: 'localhost',
  POSTGRES_USER: 'job_tracker',
  POSTGRES_PASSWORD: 'db-password-for-tests',
  POSTGRES_DB: 'job_tracker',
  REDIS_HOST: 'localhost',
  REDIS_PASSWORD: 'redis-password-for-tests',
  JWT_ACCESS_SECRET: 'test-secret-that-is-at-least-32-chars-long',
  CORS_ORIGIN: 'http://localhost:5173',
};

/** Builds the LLM client through `LlmModule`; overrides set or remove single variables. */
async function buildClient(
  overrides: Record<string, string | undefined>,
): Promise<LlmClient> {
  for (const [key, value] of Object.entries({
    ...REQUIRED_ENV,
    ...overrides,
  })) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        validate: validateEnv,
      }),
      LlmModule,
    ],
  }).compile();
  return moduleRef.get(LlmClient);
}

describe('LlmModule with the real ConfigModule', () => {
  const savedEnv = { ...process.env };

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, savedEnv);
  });

  it('is not configured when LLM_API_KEY is blank, even with a URL and model', async () => {
    const client = await buildClient({
      LLM_API_KEY: '   ',
      LLM_BASE_URL: 'https://llm.example.test/v1',
      LLM_MODEL: 'test-model',
    });

    expect(client.isConfigured).toBe(false);
  });

  it('is not configured when every LLM variable is unset', async () => {
    const client = await buildClient({
      LLM_API_KEY: undefined,
      LLM_BASE_URL: undefined,
      LLM_MODEL: undefined,
      LLM_EXTRA_BODY: undefined,
    });

    expect(client.isConfigured).toBe(false);
  });

  it('is configured when the key, base URL and model are all set', async () => {
    const client = await buildClient({
      LLM_API_KEY: 'test-api-key',
      LLM_BASE_URL: 'https://llm.example.test/v1',
      LLM_MODEL: 'test-model',
      LLM_EXTRA_BODY: '{"thinking":{"type":"disabled"}}',
    });

    expect(client.isConfigured).toBe(true);
  });
});
