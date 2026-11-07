import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  HealthIndicatorService,
  type HealthIndicatorResult,
} from '@nestjs/terminus';
import {
  HEALTH_CHECK_TIMEOUT_MS,
  REDIS_CLIENT,
  REDIS_DOWN_MESSAGE,
} from '@/common/constants.js';
import { ErrorCodeReader } from '@/common/utils/error-code-reader.js';
import type { RedisPingClient } from '@/common/types.js';
import { TimeoutRunner } from '@/common/utils/timeout-runner.js';

/** Terminus health indicator for the shared Redis client. */
@Injectable()
export class RedisHealthIndicator {
  private readonly logger = new Logger(RedisHealthIndicator.name);

  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: RedisPingClient,
    private readonly healthIndicatorService: HealthIndicatorService,
    private readonly errorCodes: ErrorCodeReader = new ErrorCodeReader(),
    private readonly timeoutRunner: TimeoutRunner = new TimeoutRunner(),
  ) {}

  /**
   * Pings Redis and reports it as up when it answers `PONG` within
   * `HEALTH_CHECK_TIMEOUT_MS`, otherwise as down with a generic message.
   * Failures (including the timeout) are logged at WARN with the error code only.
   *
   * @param key - Key of the indicator in the health check response, for example `redis`.
   * @returns The indicator result; never throws.
   */
  async isHealthy<const Key extends string>(
    key: Key,
  ): Promise<HealthIndicatorResult<Key>> {
    const indicator = this.healthIndicatorService.check(key);
    try {
      const reply = await this.timeoutRunner.run(
        this.redis.ping(),
        HEALTH_CHECK_TIMEOUT_MS,
      );
      return reply === 'PONG'
        ? indicator.up()
        : indicator.down({ message: REDIS_DOWN_MESSAGE });
    } catch (error) {
      this.logger.warn({
        msg: 'redis health check failed',
        errorCode: this.errorCodes.read(error),
      });
      return indicator.down({ message: REDIS_DOWN_MESSAGE });
    }
  }
}
