// Shared by playwright.config.ts, the database helper and the fixtures. Runs as plain
// TypeScript with Node's type stripping, so it uses erasable syntax only (no enums, no
// namespaces, no parameter properties) and `.ts` import extensions.
//
// Every setting of the e2e run is written here. None is read from the shell or from an
// env file (such as apps/api/.env), so a run cannot pick up development credentials and
// behaves the same on every machine and in CI. The values are throwaway test-only
// ones for the containers of docker-compose.e2e.yml, not secrets.

/**
 * PostgreSQL of docker-compose.e2e.yml. Keep in step with that file; e2e-env.test.ts
 * compares them. The api e2e suite uses `job_tracker_e2e`, so the names never meet.
 */
export const E2E_POSTGRES = {
  // 127.0.0.1, not localhost: the container port is bound to the IPv4 loopback only.
  host: '127.0.0.1',
  port: 15432,
  user: 'test',
  password: 'e2e-postgres-password-16+',
  database: 'job_tracker_web_e2e',
} as const;

/**
 * Redis of docker-compose.e2e.yml. Keep in step with that file; e2e-env.test.ts
 * compares them.
 */
export const E2E_REDIS = {
  // 127.0.0.1, not localhost: the container port is bound to the IPv4 loopback only.
  host: '127.0.0.1',
  port: 16379,
  password: 'e2e-redis-password-16+',
} as const;

/** PostgreSQL database of the e2e run. Never point it at development data. */
export const E2E_POSTGRES_DB: string = E2E_POSTGRES.database;

/**
 * Redis logical database of the e2e run. The fixtures flush it before each test, so it
 * must differ from development (0) and from the api e2e suite (1).
 */
export const E2E_REDIS_DB: number = 2;

/** Port of the api started for the e2e run. */
export const E2E_API_PORT = 3100;

/** Port of `vite preview` started for the e2e run. */
export const E2E_WEB_PORT = 4173;

/** Base URL of the api started for the run; the web preview proxies `/api` to it. */
export const E2E_API_URL = `http://localhost:${E2E_API_PORT}`;

/** Origin of the web app under test. It is also the only allowed CORS origin of the api. */
export const E2E_WEB_URL = `http://localhost:${E2E_WEB_PORT}`;

/** Test-only signing secret for the access tokens. It never leaves the e2e run. */
const E2E_JWT_ACCESS_SECRET = 'e2e-only-jwt-secret-not-for-production-use';

/**
 * Environment of the api started for the e2e run: every variable the api reads
 * (apps/api/src/config/env.validation.ts), written out; e2e-env.test.ts checks that none
 * is missing. Playwright passes the shell's variables too, but these values take
 * precedence, so a shell export cannot change the run. `NODE_ENV=test` makes the api and
 * the TypeORM CLI data source ignore `apps/api/.env`.
 */
export function apiEnv(): Record<string, string> {
  return {
    NODE_ENV: 'test',
    PORT: String(E2E_API_PORT),
    LOG_LEVEL: 'warn',
    POSTGRES_HOST: E2E_POSTGRES.host,
    POSTGRES_PORT: String(E2E_POSTGRES.port),
    POSTGRES_USER: E2E_POSTGRES.user,
    POSTGRES_PASSWORD: E2E_POSTGRES.password,
    POSTGRES_DB: E2E_POSTGRES_DB,
    // The e2e containers are plain local ones without TLS.
    POSTGRES_TLS: 'false',
    REDIS_HOST: E2E_REDIS.host,
    REDIS_PORT: String(E2E_REDIS.port),
    REDIS_PASSWORD: E2E_REDIS.password,
    REDIS_DB: String(E2E_REDIS_DB),
    REDIS_TLS: 'false',
    JWT_ACCESS_SECRET: E2E_JWT_ACCESS_SECRET,
    // Pinned on purpose, although they equal the api defaults today: a change of a
    // default must not silently change the e2e run.
    JWT_ACCESS_TTL_SECONDS: '900',
    REFRESH_TOKEN_TTL_SECONDS: '2592000',
    CORS_ORIGIN: E2E_WEB_URL,
    ERROR_TYPE_BASE_URL: 'https://job-tracker.example/errors',
    // The e2e run has no trusted proxy in front of the api. A blank ORIGIN_SECRET turns the
    // origin check off, and REQUIRE_ORIGIN_SECRET 'false' keeps the api from refusing to
    // start without it. Pinning both keeps values from the outer environment out of the run.
    ORIGIN_SECRET: '',
    REQUIRE_ORIGIN_SECRET: 'false',
    // Blank values keep the LLM feature off. Pinning them stops a real key in the developer's
    // shell from reaching the run, so e2e never calls a real provider.
    LLM_API_KEY: '',
    LLM_BASE_URL: '',
    LLM_MODEL: '',
    LLM_EXTRA_BODY: '',
    // Blank values keep company logos off. Pinning them stops real storage credentials in the
    // developer's shell from reaching the run, so e2e never writes to a real bucket.
    S3_ENDPOINT: '',
    S3_REGION: '',
    S3_BUCKET: '',
    S3_PUBLIC_URL: '',
    S3_ACCESS_KEY_ID: '',
    S3_SECRET_ACCESS_KEY: '',
  };
}

/**
 * Environment of `vite preview` for the e2e run: the proxy target, which
 * apps/web/vite.config.ts reads from `API_PROXY_TARGET` when Vite starts.
 */
export function webEnv(): Record<string, string> {
  return { API_PROXY_TARGET: E2E_API_URL };
}
