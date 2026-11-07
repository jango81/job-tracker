import { Inject, Injectable } from '@nestjs/common';
import type {
  ThrottlerModuleOptions,
  ThrottlerOptionsFactory,
} from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import type { Redis } from 'ioredis';
import { REDIS_CLIENT } from '@/common/constants.js';
import {
  DEFAULT_THROTTLE,
  DEFAULT_THROTTLER_NAME,
} from './throttling.constants.js';

/**
 * Configures `ThrottlerModule`: one named throttler with the default limit, counted
 * in Redis through the shared client, so every API instance sees the same counters.
 */
@Injectable()
export class ThrottlerConfigFactory implements ThrottlerOptionsFactory {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  /** Builds the module options. The storage reuses the client and never closes it. */
  createThrottlerOptions(): ThrottlerModuleOptions {
    return {
      throttlers: [{ name: DEFAULT_THROTTLER_NAME, ...DEFAULT_THROTTLE }],
      storage: new ThrottlerStorageRedisService(this.redis),
    };
  }
}
