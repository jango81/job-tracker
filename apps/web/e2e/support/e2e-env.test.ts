import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  apiEnv,
  E2E_POSTGRES,
  E2E_REDIS,
  E2E_REDIS_DB,
  E2E_WEB_URL,
  osEnv,
  webEnv,
} from './e2e-env.ts';

const COMPOSE_FILE = readFileSync(
  new URL('../../../../docker-compose.e2e.yml', import.meta.url),
  'utf8',
);

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1'];

/** A shell environment with values that must never reach the e2e servers. */
const POISONED_SOURCE = {
  PATH: '/usr/bin',
  HOME: '/home/dev',
  NODE_ENV: 'production',
  NODE_OPTIONS: '--require ./evil.js',
  POSTGRES_HOST: 'db.example.invalid',
  POSTGRES_PASSWORD: 'leaked-dev-password',
  REDIS_DB: '0',
  JWT_ACCESS_SECRET: 'leaked-dev-secret',
  GITHUB_TOKEN: 'ghp_leaked',
  CI: 'true',
};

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

describe('osEnv', () => {
  it('keeps the OS variables and drops everything else', () => {
    expect(osEnv(POISONED_SOURCE, 'linux')).toEqual({
      PATH: '/usr/bin',
      HOME: '/home/dev',
    });
  });

  it('matches Windows names without case and keeps their spelling', () => {
    const env = osEnv(
      {
        Path: 'C:\\Windows',
        SystemRoot: 'C:\\Windows',
        COMSPEC: 'C:\\Windows\\system32\\cmd.exe',
        PATHEXT: '.COM;.EXE',
        POSTGRES_PASSWORD: 'leaked-dev-password',
      },
      'win32',
    );

    expect(env).toEqual({
      Path: 'C:\\Windows',
      SystemRoot: 'C:\\Windows',
      COMSPEC: 'C:\\Windows\\system32\\cmd.exe',
      PATHEXT: '.COM;.EXE',
    });
  });

  it('does not match Windows-only names on other platforms', () => {
    expect(osEnv({ SystemRoot: 'C:\\Windows', Path: 'x' }, 'linux')).toEqual(
      {},
    );
  });

  it('skips unset variables', () => {
    expect(osEnv({ PATH: undefined, HOME: '/home/dev' }, 'linux')).toEqual({
      HOME: '/home/dev',
    });
  });
});

describe('apiEnv', () => {
  it('uses the e2e values whatever the shell holds', () => {
    const env = apiEnv(POISONED_SOURCE, 'linux');

    expect(env).toMatchObject({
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
    });
  });

  it('passes no shell variable other than the OS ones', () => {
    const env = apiEnv(POISONED_SOURCE, 'linux');

    expect(env).not.toHaveProperty('NODE_OPTIONS');
    expect(env).not.toHaveProperty('GITHUB_TOKEN');
    expect(env).not.toHaveProperty('CI');
    expect(Object.values(env)).not.toContain('leaked-dev-password');
    expect(Object.values(env)).not.toContain('leaked-dev-secret');
  });
});

describe('webEnv', () => {
  it('holds the OS variables and the proxy target only', () => {
    expect(webEnv(POISONED_SOURCE, 'linux')).toEqual({
      PATH: '/usr/bin',
      HOME: '/home/dev',
      API_PROXY_TARGET: 'http://localhost:3100',
    });
  });
});
