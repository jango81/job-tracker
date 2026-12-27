import { isIP } from 'node:net';
import type { ConnectionOptions } from 'node:tls';
import type { RedisOptions } from 'ioredis';
import type { EnvironmentVariables } from '@/config/env.validation.js';

/** Upper bound for establishing a TCP connection to Redis, in milliseconds. */
const REDIS_CONNECT_TIMEOUT_MS = 2000;

/**
 * Builds the ioredis client options.
 *
 * Commands fail fast while Redis is unreachable (no offline queue, one retry), so a
 * Redis outage degrades features and the health check instead of hanging requests.
 * When `REDIS_TLS` is on, the connection uses TLS with `rejectUnauthorized: true`, set
 * explicitly so that `NODE_TLS_REJECT_UNAUTHORIZED=0` in the environment cannot turn
 * certificate verification off. `servername` (SNI) is the host name; it is left out when
 * the host is an IP address, because SNI must not carry an IP. When `REDIS_TLS` is off,
 * no `tls` option is passed and the connection is plain.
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
  const tls: ConnectionOptions | undefined = env.REDIS_TLS
    ? buildTlsOptions(env.REDIS_HOST)
    : undefined;
  return {
    host: env.REDIS_HOST,
    port: env.REDIS_PORT,
    password: env.REDIS_PASSWORD,
    db: env.REDIS_DB,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    connectTimeout: REDIS_CONNECT_TIMEOUT_MS,
    ...(tls === undefined ? {} : { tls }),
  };
}

/**
 * TLS options for a Redis host: verification on, and SNI from the host name unless the
 * host is an IP address.
 *
 * @param host - Host name or IP address of the Redis server.
 * @returns The `tls` options passed to ioredis.
 */
function buildTlsOptions(host: string): ConnectionOptions {
  return isIP(host) === 0
    ? { rejectUnauthorized: true, servername: host }
    : { rejectUnauthorized: true };
}
