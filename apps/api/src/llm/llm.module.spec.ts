import { createServer, type Server } from 'node:http';
import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from '@/config/env.validation.js';
import { LlmClient } from './llm-client.js';
import { LlmModule } from './llm.module.js';

/** The request as the stub provider received it. */
interface ReceivedRequest {
  readonly path: string;
  readonly authorization: string | undefined;
  readonly body: string;
}

/** A complete chat answer whose content is a valid JSON object. */
const COMPLETION = JSON.stringify({
  choices: [
    {
      finish_reason: 'stop',
      message: { role: 'assistant', content: '{"ok":true}' },
    },
  ],
});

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

/**
 * Starts a local stub provider on 127.0.0.1 that records each request and answers with a
 * valid completion. The server is kept in `servers`, so the caller can close it.
 *
 * @returns The bound TCP port.
 */
async function startStubProvider(
  received: ReceivedRequest[],
  servers: Server[],
): Promise<number> {
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });
    request.on('end', () => {
      received.push({
        path: request.url ?? '',
        authorization: request.headers.authorization,
        body: Buffer.concat(chunks).toString('utf8'),
      });
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(COMPLETION);
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('stub provider has no TCP port');
  }
  return address.port;
}

describe('LlmModule with the real ConfigModule', () => {
  const savedEnv = { ...process.env };
  const openServers: Server[] = [];

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, savedEnv);
  });

  afterEach(async () => {
    await Promise.all(
      openServers.splice(0).map(
        (server) =>
          new Promise<void>((resolve, reject) => {
            server.closeAllConnections();
            server.close((error) => (error ? reject(error) : resolve()));
          }),
      ),
    );
  });

  it('sends the configured path, key, model and extra body through the real module', async () => {
    const received: ReceivedRequest[] = [];
    const port = await startStubProvider(received, openServers);
    const client = await buildClient({
      LLM_API_KEY: 'module-api-key',
      LLM_BASE_URL: `http://127.0.0.1:${port}/v1`,
      LLM_MODEL: 'module-model',
      LLM_EXTRA_BODY: '{"thinking":{"type":"disabled"}}',
    });

    const result = await client.completeJson(
      { messages: [{ role: 'user', content: 'Input text.' }], maxTokens: 64 },
      new AbortController().signal,
    );

    expect(result.content).toEqual({ ok: true });
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({
      path: '/v1/chat/completions',
      authorization: 'Bearer module-api-key',
    });
    expect(JSON.parse(received[0].body)).toMatchObject({
      model: 'module-model',
      thinking: { type: 'disabled' },
    });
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
