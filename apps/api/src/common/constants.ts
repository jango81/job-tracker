// Constants shared by more than one file. File-private details stay next to their code.

// ---------------------------------------------------------------------------
// Logging
// ---------------------------------------------------------------------------

/** Log levels accepted by pino. */
export const LOG_LEVELS = [
  'fatal',
  'error',
  'warn',
  'info',
  'debug',
  'trace',
  'silent',
] as const;

// ---------------------------------------------------------------------------
// HTTP API
// ---------------------------------------------------------------------------

/** Global route prefix: every endpoint lives under `/api`. */
export const API_PREFIX = 'api';

/** Current major API version, used in the URI as `/api/v1/...`. */
export const API_VERSION = '1';

/** Maximum accepted JSON request body size. */
export const BODY_SIZE_LIMIT = '100kb';

/** Header that carries the correlation id in both directions. */
export const REQUEST_ID_HEADER = 'X-Request-Id';

/** Header that the trusted proxy uses to prove a request came through it (see `ORIGIN_SECRET`). */
export const ORIGIN_SECRET_HEADER = 'X-Origin-Secret';

/** Path of the Swagger UI; the JSON document is served at `${SWAGGER_PATH}-json`. */
export const SWAGGER_PATH = `${API_PREFIX}/docs`;

// ---------------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------------

/** Name of the HttpOnly cookie that carries the refresh token. */
export const REFRESH_TOKEN_COOKIE = 'refresh_token';

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------

/**
 * Upper bound for opening a PostgreSQL connection, in milliseconds. Without it, pg
 * waits indefinitely on an unreachable host, which stalls boot, health checks and
 * requests waiting for a pooled connection.
 */
export const DATABASE_CONNECT_TIMEOUT_MS = 3000;

// ---------------------------------------------------------------------------
// Health checks
// ---------------------------------------------------------------------------

/** Controller route of the health endpoint, relative to prefix and version. */
export const HEALTH_ROUTE = 'health';

/** Full request path of the health endpoint, `/api/v1/health`. */
export const HEALTH_PATH = `/${API_PREFIX}/v${API_VERSION}/${HEALTH_ROUTE}`;

/** Route segment of the liveness endpoint, relative to the health route. */
export const HEALTH_LIVE_SEGMENT = 'live';

/**
 * Full request path of the liveness endpoint, `/api/v1/health/live`. It never touches
 * a dependency, so probes can poll it without waking or loading PostgreSQL and Redis.
 */
export const HEALTH_LIVE_PATH = `${HEALTH_PATH}/${HEALTH_LIVE_SEGMENT}`;

/** Maximum time a single dependency check may take before it counts as down. */
export const HEALTH_CHECK_TIMEOUT_MS = 1000;

/** Public reason when PostgreSQL is down; connection details stay in the server logs. */
export const DATABASE_DOWN_MESSAGE = 'Database is not reachable';

/** Public reason when Redis is down; connection details stay in the server logs. */
export const REDIS_DOWN_MESSAGE = 'Redis is not reachable';

// ---------------------------------------------------------------------------
// Dependency injection tokens
// ---------------------------------------------------------------------------

/** Injection token of the shared ioredis client. */
export const REDIS_CLIENT = Symbol('REDIS_CLIENT');
