import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { defineConfig } from 'vitest/config';
import { E2E_POSTGRES_DB, E2E_REDIS_DB } from './test/setup/e2e.constants.js';
import { LoopbackEndpointCheck } from './test/setup/loopback-endpoint.check.js';

/** Local env file with the connection settings of `make infra`; absent in CI. */
const LOCAL_ENV_FILE = join(import.meta.dirname, '.env');

/** Connection settings of the running PostgreSQL and Redis, with CI-style fallbacks. */
const CONNECTION_FALLBACKS = {
  POSTGRES_HOST: 'localhost',
  POSTGRES_PORT: '5432',
  POSTGRES_USER: 'test',
  POSTGRES_PASSWORD: 'e2e-postgres-password-16+',
  REDIS_HOST: 'localhost',
  REDIS_PORT: '6379',
  REDIS_PASSWORD: 'e2e-redis-password-16+',
} as const;

const localEnv = existsSync(LOCAL_ENV_FILE)
  ? parseEnv(readFileSync(LOCAL_ENV_FILE, 'utf8'))
  : {};

// Only the connection settings are taken from the environment (CI) or the local
// .env file; everything else is fixed so the tests behave the same everywhere.
const connectionEnv = Object.fromEntries(
  Object.entries(CONNECTION_FALLBACKS).map(([name, fallback]) => [
    name,
    process.env[name] ?? localEnv[name] ?? fallback,
  ]),
);

/**
 * Storage fallbacks: the dev compose defaults of the `seaweedfs` service in `docker-compose.yml`.
 * They are not the isolated e2e stack (`docker-compose.e2e.yml`, key `job_tracker_e2e`): a run
 * against that stack passes its values in the environment, as the CI "API e2e tests" step does.
 */
const STORAGE_FALLBACKS = {
  S3_ENDPOINT: 'http://localhost:8333',
  S3_ACCESS_KEY_ID: 'job_tracker_local',
  S3_SECRET_ACCESS_KEY: 'job-tracker-local-only',
} as const;

// A blank value counts as not set and falls through to the next source, because
// .env.example leaves the credentials empty.
const storageEnv = Object.fromEntries(
  Object.entries(STORAGE_FALLBACKS).map(([name, fallback]) => [
    name,
    [process.env[name], localEnv[name]].find(
      (value) => value !== undefined && value.trim() !== '',
    ) ?? fallback,
  ]),
);

// Checked when the config loads, before any test: the suite writes real files, so it may
// only use a local endpoint. Throws, without the value, for any other host.
const storageEndpoint = new LoopbackEndpointCheck().requireLoopback(
  storageEnv.S3_ENDPOINT,
);

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Creates the e2e database when missing and applies the migrations.
    globalSetup: ['./test/setup/global-setup.ts'],
    // The suites share one database and one Redis database and reset them between
    // tests, so the files must not run at the same time.
    fileParallelism: false,
    env: {
      ...connectionEnv,
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      POSTGRES_DB: E2E_POSTGRES_DB,
      REDIS_DB: String(E2E_REDIS_DB),
      JWT_ACCESS_SECRET: 'e2e-test-secret-that-is-at-least-32-chars',
      CORS_ORIGIN: 'http://allowed.test',
      // Blank, as in .env.example: the origin check is off. origin-secret.e2e-spec.ts sets its own.
      ORIGIN_SECRET: '',
      // Blank, as in .env.example: the LLM feature is off, so a real key from the developer's shell never reaches the API e2e run.
      LLM_API_KEY: '',
      LLM_BASE_URL: '',
      LLM_MODEL: '',
      LLM_EXTRA_BODY: '',
      // Logo storage is on, against the local S3 service only (checked above). The bucket and region are fixed.
      S3_ENDPOINT: storageEndpoint,
      S3_REGION: 'us-east-1',
      S3_BUCKET: 'company-logos',
      S3_PUBLIC_URL: `${storageEndpoint}/company-logos`,
      S3_ACCESS_KEY_ID: storageEnv.S3_ACCESS_KEY_ID,
      S3_SECRET_ACCESS_KEY: storageEnv.S3_SECRET_ACCESS_KEY,
    },
  },
});
