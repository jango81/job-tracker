import {
  Global,
  Inject,
  Logger,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import { REDIS_CLIENT } from '@/common/constants.js';
import { ErrorCodeReader } from '@/common/utils/error-code-reader.js';

/** Upper bound for establishing a TCP connection to Redis, in milliseconds. */
const REDIS_CONNECT_TIMEOUT_MS = 2000;

/**
 * Creates the shared Redis client.
 *
 * Commands fail fast while Redis is unreachable (no offline queue, one retry), so a
 * Redis outage degrades features and the health check instead of hanging requests.
 * Connection errors are logged once per outage, without connection details (host, port, password).
 *
 * @param config - Validated configuration service.
 * @returns A connecting ioredis client.
 */
function createRedisClient(
  config: ConfigService<EnvironmentVariables, true>,
): Redis {
  const logger = new Logger('Redis');
  const client = new Redis({
    host: config.get('REDIS_HOST', { infer: true }),
    port: config.get('REDIS_PORT', { infer: true }),
    password: config.get('REDIS_PASSWORD', { infer: true }),
    db: config.get('REDIS_DB', { infer: true }),
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    connectTimeout: REDIS_CONNECT_TIMEOUT_MS,
  });

  const errorCodes = new ErrorCodeReader();
  let unavailable = false;
  client.on('error', (error: unknown) => {
    if (unavailable) {
      return;
    }
    unavailable = true;
    logger.warn({
      msg: 'redis connection error',
      errorCode: errorCodes.read(error),
    });
  });
  client.on('ready', () => {
    if (unavailable) {
      unavailable = false;
      logger.log('redis connection restored');
    }
  });

  return client;
}

/** Global Redis client, available everywhere through the `REDIS_CLIENT` token. */
@Global()
@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: createRedisClient,
    },
  ],
  exports: [REDIS_CLIENT],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(
    @Inject(REDIS_CLIENT)
    private readonly redis: Pick<Redis, 'quit' | 'disconnect'>,
  ) {}

  /**
   * Closes the Redis connection when the app shuts down. `quit` rejects while Redis
   * is unreachable; the connection is then dropped to stop reconnect attempts.
   */
  async onApplicationShutdown(): Promise<void> {
    try {
      await this.redis.quit();
    } catch {
      this.redis.disconnect();
    }
  }
}
