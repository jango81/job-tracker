import type { INestApplication } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { DataSource } from 'typeorm';
import { REDIS_CLIENT } from '@/common/constants.js';
import { E2E_POSTGRES_DB, E2E_REDIS_DB } from '../setup/e2e.constants.js';

/**
 * Resets the real PostgreSQL and Redis used by an e2e app, so every test starts from
 * an empty state. It refuses to work against anything but the dedicated e2e databases.
 */
export class TestInfrastructure {
  private readonly dataSource: DataSource;
  private readonly redis: Redis;

  /**
   * @param app - An initialized e2e app (see `createTestApp`).
   * @throws Error when the app is not connected to the e2e databases.
   */
  constructor(app: INestApplication) {
    this.dataSource = app.get(DataSource);
    this.redis = app.get<Redis>(REDIS_CLIENT);
    this.assertTestTargets();
  }

  /** Empties every entity table and the Redis test database. */
  async reset(): Promise<void> {
    await this.truncateTables();
    await this.redis.flushdb();
  }

  /** Truncates all entity tables in one statement, restarting sequences. */
  private async truncateTables(): Promise<void> {
    const tables = this.dataSource.entityMetadatas.map((metadata) =>
      this.dataSource.driver.escape(metadata.tableName),
    );
    if (tables.length === 0) {
      return;
    }
    await this.dataSource.query(
      `TRUNCATE ${tables.join(', ')} RESTART IDENTITY CASCADE`,
    );
  }

  /** Guards against wiping a development database through a misconfigured env. */
  private assertTestTargets(): void {
    const database = this.dataSource.options.database;
    const redisDb = this.redis.options.db;
    if (database !== E2E_POSTGRES_DB || redisDb !== E2E_REDIS_DB) {
      throw new Error(
        `TestInfrastructure works only on PostgreSQL "${E2E_POSTGRES_DB}" and Redis db ${E2E_REDIS_DB}`,
      );
    }
  }
}
