// Shared by playwright.config.ts, run-with-env.ts, the database helper and the fixtures.
// Runs as plain TypeScript with Node's type stripping, so it uses erasable syntax only
// (no enums, no namespaces, no parameter properties) and `.ts` import extensions.
//
// Every setting of the e2e run is written here. Nothing is read from the shell or from
// an env file (such as apps/api/.env), so a run cannot pick up development credentials
// and behaves the same on every machine and in CI. The values are throwaway test-only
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

/** Environment variables as `process.env` holds them. */
export type EnvSource = Readonly<Record<string, string | undefined>>;

/** OS variables a child process needs to find and run node and pnpm, on every platform. */
const OS_ENV_NAMES: readonly string[] = ['PATH', 'HOME', 'TMPDIR'];

/** Extra OS variables on Windows, where node, pnpm and cmd.exe need a few more. */
const WINDOWS_OS_ENV_NAMES: readonly string[] = [
  'PATHEXT',
  'SystemRoot',
  'SystemDrive',
  'windir',
  'ComSpec',
  'TEMP',
  'TMP',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'HOMEDRIVE',
  'HOMEPATH',
];

/**
 * The OS variables of `source` that a child process needs, and nothing else: no
 * credentials, tokens or `NODE_OPTIONS` from the shell reach the servers of the run.
 * Names are matched without case on Windows, where PATH is often spelled `Path`; the
 * original spelling is kept.
 */
export function osEnv(
  source: EnvSource,
  platform: NodeJS.Platform,
): Record<string, string> {
  const windows = platform === 'win32';
  const wanted = new Set(
    (windows ? [...OS_ENV_NAMES, ...WINDOWS_OS_ENV_NAMES] : OS_ENV_NAMES).map(
      (name) => (windows ? name.toUpperCase() : name),
    ),
  );
  const result: Record<string, string> = {};
  for (const [name, value] of Object.entries(source)) {
    if (
      value !== undefined &&
      wanted.has(windows ? name.toUpperCase() : name)
    ) {
      result[name] = value;
    }
  }
  return result;
}

/**
 * Environment of the api started for the e2e run: the OS variables from `osEnv()` and
 * every api setting, written out. `NODE_ENV=test` makes the api and the TypeORM CLI data
 * source ignore `apps/api/.env`.
 */
export function apiEnv(
  source: EnvSource = process.env,
  platform: NodeJS.Platform = process.platform,
): Record<string, string> {
  return {
    ...osEnv(source, platform),
    NODE_ENV: 'test',
    PORT: String(E2E_API_PORT),
    LOG_LEVEL: 'warn',
    POSTGRES_HOST: E2E_POSTGRES.host,
    POSTGRES_PORT: String(E2E_POSTGRES.port),
    POSTGRES_USER: E2E_POSTGRES.user,
    POSTGRES_PASSWORD: E2E_POSTGRES.password,
    POSTGRES_DB: E2E_POSTGRES_DB,
    REDIS_HOST: E2E_REDIS.host,
    REDIS_PORT: String(E2E_REDIS.port),
    REDIS_PASSWORD: E2E_REDIS.password,
    REDIS_DB: String(E2E_REDIS_DB),
    JWT_ACCESS_SECRET: E2E_JWT_ACCESS_SECRET,
    // Pinned on purpose, although they equal the api defaults today: a change of a
    // default must not silently change the e2e run.
    JWT_ACCESS_TTL_SECONDS: '900',
    REFRESH_TOKEN_TTL_SECONDS: '2592000',
    CORS_ORIGIN: E2E_WEB_URL,
    ERROR_TYPE_BASE_URL: 'https://job-tracker.example/errors',
  };
}

/**
 * Environment of `vite preview` for the e2e run: the OS variables and the proxy target.
 * vite.config.ts reads `API_PROXY_TARGET` when Vite starts.
 */
export function webEnv(
  source: EnvSource = process.env,
  platform: NodeJS.Platform = process.platform,
): Record<string, string> {
  return {
    ...osEnv(source, platform),
    API_PROXY_TARGET: E2E_API_URL,
  };
}
