import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { defineConfig } from 'vitest/config';
import { E2E_POSTGRES_DB, E2E_REDIS_DB } from './test/setup/e2e.constants.js';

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
      // Blank, as in .env.example: logo storage is off, so real storage settings from the developer's shell never reach the API e2e run.
      S3_ENDPOINT: '',
      S3_REGION: '',
      S3_BUCKET: '',
      S3_PUBLIC_URL: '',
      S3_ACCESS_KEY_ID: '',
      S3_SECRET_ACCESS_KEY: '',
    },
  },
});
