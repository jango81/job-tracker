import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  apiEnv,
  E2E_POSTGRES,
  E2E_REDIS,
  E2E_REDIS_DB,
  E2E_WEB_URL,
  webEnv,
} from './e2e-env.ts';

const COMPOSE_FILE = readFileSync(
  new URL('../../../docker-compose.e2e.yml', import.meta.url),
  'utf8',
);

/** The api's env schema: one class field per variable the api reads. */
const API_ENV_VALIDATION = readFileSync(
  new URL('../../api/src/config/env.validation.ts', import.meta.url),
  'utf8',
);

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1'];

describe('e2e infrastructure settings', () => {
  it('match the containers of docker-compose.e2e.yml', () => {
    expect(COMPOSE_FILE).toContain(`'127.0.0.1:${E2E_POSTGRES.port}:5432'`);
    expect(COMPOSE_FILE).toContain(`POSTGRES_USER: ${E2E_POSTGRES.user}\n`);
    expect(COMPOSE_FILE).toContain(
      `POSTGRES_PASSWORD: ${E2E_POSTGRES.password}\n`,
    );
    expect(COMPOSE_FILE).toContain(`POSTGRES_DB: ${E2E_POSTGRES.database}\n`);
    expect(COMPOSE_FILE).toContain(`'127.0.0.1:${E2E_REDIS.port}:6379'`);
    expect(COMPOSE_FILE).toContain(`REDIS_PASSWORD: ${E2E_REDIS.password}\n`);
  });

  it('point at this machine only', () => {
    expect(LOCAL_HOSTS).toContain(E2E_POSTGRES.host);
    expect(LOCAL_HOSTS).toContain(E2E_REDIS.host);
  });

  it('use Redis database 2, which no other environment uses', () => {
    expect(E2E_REDIS_DB).toBe(2);
  });
});

describe('apiEnv', () => {
  it('sets every variable the api reads, so none comes from the shell', () => {
    const apiVariables = [
      ...API_ENV_VALIDATION.matchAll(/^ {2}([A-Z][A-Z0-9_]*)[!?]?:/gm),
    ].map(([, name]) => name);

    expect(apiVariables).not.toHaveLength(0);
    expect(Object.keys(apiEnv()).sort()).toEqual(apiVariables.sort());
  });

  it('holds the e2e values', () => {
    expect(apiEnv()).toMatchObject({
      NODE_ENV: 'test',
      PORT: '3100',
      POSTGRES_HOST: E2E_POSTGRES.host,
      POSTGRES_PORT: String(E2E_POSTGRES.port),
      POSTGRES_PASSWORD: E2E_POSTGRES.password,
      POSTGRES_DB: E2E_POSTGRES.database,
      REDIS_HOST: E2E_REDIS.host,
      REDIS_PORT: String(E2E_REDIS.port),
      REDIS_PASSWORD: E2E_REDIS.password,
      REDIS_DB: '2',
      JWT_ACCESS_SECRET: 'e2e-only-jwt-secret-not-for-production-use',
      CORS_ORIGIN: E2E_WEB_URL,
      LLM_API_KEY: '',
      S3_ACCESS_KEY_ID: '',
      S3_SECRET_ACCESS_KEY: '',
    });
  });
});

describe('webEnv', () => {
  it('points the preview proxy at the e2e api', () => {
    expect(webEnv()).toEqual({ API_PROXY_TARGET: 'http://localhost:3100' });
  });
});
