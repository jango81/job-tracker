import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

// Shared by playwright.config.ts, the database helper and the fixtures. Runs as plain
// TypeScript with Node's type stripping, so it uses erasable syntax only (no enums,
// no namespaces, no parameter properties) and `.ts` import extensions.

/**
 * PostgreSQL database of the e2e stack. The api e2e suite truncates `job_tracker_e2e`,
 * so the web suite uses its own database. Never point it at development data.
 */
export const E2E_POSTGRES_DB = 'job_tracker_web_e2e';

/**
 * Redis logical database of the e2e stack. The fixtures flush it before each test, so
 * it must differ from development (0) and from the api e2e suite (1).
 */
export const E2E_REDIS_DB = 2;

/** Port of the api started for the e2e run. */
export const E2E_API_PORT = 3100;

/** Port of `vite preview` started for the e2e run. */
export const E2E_WEB_PORT = 4173;

/** Origin of the web app under test. It is also the only allowed CORS origin of the api. */
export const E2E_WEB_URL = `http://localhost:${E2E_WEB_PORT}`;

/** Test-only signing secret for the access tokens. It never leaves the e2e run. */
const E2E_JWT_ACCESS_SECRET = 'e2e-only-jwt-secret-not-for-production-use';

/** Connection settings of the infrastructure the e2e run needs. */
export type ConnectionName =
  | 'POSTGRES_HOST'
  | 'POSTGRES_PORT'
  | 'POSTGRES_USER'
  | 'POSTGRES_PASSWORD'
  | 'REDIS_HOST'
  | 'REDIS_PORT'
  | 'REDIS_PASSWORD';

/**
 * Fallbacks for CI, where there is no `apps/api/.env`. They match the service containers
 * of the CI job. Keep them in step with `apps/api/vitest.config.e2e.ts`.
 */
const CONNECTION_FALLBACKS: Readonly<Record<ConnectionName, string>> = {
  POSTGRES_HOST: 'localhost',
  POSTGRES_PORT: '5432',
  POSTGRES_USER: 'test',
  POSTGRES_PASSWORD: 'e2e-postgres-password-16+',
  REDIS_HOST: 'localhost',
  REDIS_PORT: '6379',
  REDIS_PASSWORD: 'e2e-redis-password-16+',
};

/** The api's env file, written by `cp apps/api/.env.example apps/api/.env`. */
const API_ENV_FILE = new URL('../../../api/.env', import.meta.url);

const localApiEnv: Readonly<Record<string, string | undefined>> = existsSync(
  API_ENV_FILE,
)
  ? parseEnv(readFileSync(API_ENV_FILE, 'utf8'))
  : {};

/** Resolves one connection setting: the process environment, then `apps/api/.env`, then the CI fallback. */
function resolveConnection(name: ConnectionName): string {
  return process.env[name] ?? localApiEnv[name] ?? CONNECTION_FALLBACKS[name];
}

/** Connection settings of the running PostgreSQL and Redis. */
export const connection: Readonly<Record<ConnectionName, string>> = {
  POSTGRES_HOST: resolveConnection('POSTGRES_HOST'),
  POSTGRES_PORT: resolveConnection('POSTGRES_PORT'),
  POSTGRES_USER: resolveConnection('POSTGRES_USER'),
  POSTGRES_PASSWORD: resolveConnection('POSTGRES_PASSWORD'),
  REDIS_HOST: resolveConnection('REDIS_HOST'),
  REDIS_PORT: resolveConnection('REDIS_PORT'),
  REDIS_PASSWORD: resolveConnection('REDIS_PASSWORD'),
};

/** Hosts the e2e run may use without an explicit opt-out: this machine only. */
const LOCAL_HOSTS: ReadonlySet<string> = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
]);

/**
 * Refuses to run against PostgreSQL or Redis on another host. The suite creates
 * databases, runs migrations and flushes a Redis index, so it must not point at a shared
 * or remote server by accident. CI (`CI` set) is exempt: its service containers are
 * reached through `localhost`, and CI sets the variable. Anywhere else, a remote host
 * needs `E2E_ALLOW_REMOTE_INFRA=1` on purpose.
 */
export function assertLocalInfra(): void {
  if (process.env.CI || process.env.E2E_ALLOW_REMOTE_INFRA === '1') {
    return;
  }
  const remote = (['POSTGRES_HOST', 'REDIS_HOST'] as const).filter(
    (name) => !LOCAL_HOSTS.has(connection[name]),
  );
  if (remote.length > 0) {
    const details = remote
      .map((name) => `${name}=${connection[name]}`)
      .join(', ');
    throw new Error(
      `Refusing to run the e2e suite against a remote server (${details}). ` +
        'It creates databases, runs migrations and flushes Redis. Use localhost, ' +
        'or set E2E_ALLOW_REMOTE_INFRA=1 if this is a disposable server you mean to use.',
    );
  }
}

/** The current process environment without unset entries, for child processes that need PATH and friends. */
export function inheritedEnv(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  );
}

/**
 * Environment of the api started for the e2e run. Everything is set explicitly, so the
 * tests behave the same on every machine. `NODE_ENV=test` makes the api ignore `.env`.
 */
export function apiEnv(): Record<string, string> {
  return {
    ...inheritedEnv(),
    NODE_ENV: 'test',
    PORT: String(E2E_API_PORT),
    LOG_LEVEL: 'warn',
    POSTGRES_HOST: connection.POSTGRES_HOST,
    POSTGRES_PORT: connection.POSTGRES_PORT,
    POSTGRES_USER: connection.POSTGRES_USER,
    POSTGRES_PASSWORD: connection.POSTGRES_PASSWORD,
    POSTGRES_DB: E2E_POSTGRES_DB,
    REDIS_HOST: connection.REDIS_HOST,
    REDIS_PORT: connection.REDIS_PORT,
    REDIS_PASSWORD: connection.REDIS_PASSWORD,
    REDIS_DB: String(E2E_REDIS_DB),
    JWT_ACCESS_SECRET: E2E_JWT_ACCESS_SECRET,
    CORS_ORIGIN: E2E_WEB_URL,
  };
}
