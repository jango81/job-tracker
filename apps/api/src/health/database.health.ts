import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  HealthIndicatorService,
  type HealthIndicatorResult,
} from '@nestjs/terminus';
import { DataSource } from 'typeorm';
import {
  DATABASE_DOWN_MESSAGE,
  HEALTH_CHECK_TIMEOUT_MS,
} from '@/common/constants.js';
import { PostgresErrorInspector } from '@/database/postgres-error-inspector.js';
import type { DatabaseQueryClient } from '@/common/types.js';
import { TimeoutRunner } from '@/common/utils/timeout-runner.js';

/**
 * Terminus health indicator for PostgreSQL. Replaces Terminus' TypeORM indicator,
 * which puts the raw driver error (host, port) into the public response.
 */
@Injectable()
export class DatabaseHealthIndicator {
  private readonly logger = new Logger(DatabaseHealthIndicator.name);

  constructor(
    @Inject(DataSource) private readonly dataSource: DatabaseQueryClient,
    private readonly healthIndicatorService: HealthIndicatorService,
    private readonly errorInspector: PostgresErrorInspector = new PostgresErrorInspector(),
    private readonly timeoutRunner: TimeoutRunner = new TimeoutRunner(),
  ) {}

  /**
   * Runs `SELECT 1` and reports the database as up when it answers within
   * `HEALTH_CHECK_TIMEOUT_MS`. On any failure it reports down with a generic message
   * and logs only the error code server-side at WARN.
   *
   * @param key - Key of the indicator in the health check response, for example `database`.
   * @returns The indicator result; never throws.
   */
  async isHealthy<const Key extends string>(
    key: Key,
  ): Promise<HealthIndicatorResult<Key>> {
    const indicator = this.healthIndicatorService.check(key);
    try {
      await this.timeoutRunner.run(
        this.dataSource.query('SELECT 1'),
        HEALTH_CHECK_TIMEOUT_MS,
      );
      return indicator.up();
    } catch (error) {
      this.logger.warn({
        msg: 'database health check failed',
        errorCode: this.errorInspector.codeOf(error),
      });
      return indicator.down({ message: DATABASE_DOWN_MESSAGE });
    }
  }
}
