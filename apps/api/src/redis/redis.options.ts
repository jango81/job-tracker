import type { RedisOptions } from 'ioredis';
import type { EnvironmentVariables } from '@/config/env.validation.js';

/** Upper bound for establishing a TCP connection to Redis, in milliseconds. */
const REDIS_CONNECT_TIMEOUT_MS = 2000;

/**
 * Builds the ioredis client options.
 *
 * Commands fail fast while Redis is unreachable (no offline queue, one retry), so a
 * Redis outage degrades features and the health check instead of hanging requests.
 * When `REDIS_TLS` is on, the connection uses TLS with an empty `tls` object, which keeps
 * certificate verification on (Node's defaults) and sends SNI from the host name. When it
 * is off, no `tls` option is passed and the connection is plain.
 *
 * @param env - Validated configuration; only the `REDIS_*` variables are used.
 * @returns Options for the ioredis `Redis` constructor.
 */
export function buildRedisOptions(
  env: Pick<
    EnvironmentVariables,
    'REDIS_HOST' | 'REDIS_PORT' | 'REDIS_PASSWORD' | 'REDIS_DB' | 'REDIS_TLS'
  >,
): RedisOptions {
  return {
    host: env.REDIS_HOST,
    port: env.REDIS_PORT,
    password: env.REDIS_PASSWORD,
    db: env.REDIS_DB,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    connectTimeout: REDIS_CONNECT_TIMEOUT_MS,
    ...(env.REDIS_TLS ? { tls: {} } : {}),
  };
}
