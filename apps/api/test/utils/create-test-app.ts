import { Global, Module, type Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import type { Redis } from 'ioredis';
import { DataSource } from 'typeorm';
import { AppModule } from '@/app.module.js';
import { configureApp } from '@/app.setup.js';
import { REDIS_CLIENT } from '@/common/constants.js';
import type { DatabaseQueryClient } from '@/common/types.js';
import { ErrorCodeReader } from '@/common/utils/error-code-reader.js';
import { PostgresErrorInspector } from '@/database/postgres-error-inspector.js';
import { DatabaseModule } from '@/database/database.module.js';

/** The Redis client methods the app touches. */
type RedisClientStub = Pick<Redis, 'ping' | 'quit' | 'disconnect'>;

/** A Redis stub that answers like a healthy server, without a network connection. */
function createRedisClientStub(): RedisClientStub {
  return {
    ping: vi.fn().mockResolvedValue('PONG'),
    quit: vi.fn().mockResolvedValue('OK'),
    disconnect: vi.fn(),
  };
}

/** A DataSource stub that answers `SELECT 1` like a healthy database. */
function createDataSourceStub(): DatabaseQueryClient {
  return { query: vi.fn().mockResolvedValue([{ '?column?': 1 }]) };
}

/** Replaces DatabaseModule so e2e tests run without PostgreSQL. */
@Global()
@Module({
  providers: [
    { provide: DataSource, useFactory: createDataSourceStub },
    PostgresErrorInspector,
    ErrorCodeReader,
  ],
  exports: [DataSource, PostgresErrorInspector],
})
class NoDatabaseModule {}

export interface CreateTestAppOptions {
  /** Extra controllers (test fixtures) mounted next to the real ones. */
  controllers?: Type[];
  /** Further overrides, for example stubbed health indicators. */
  override?: (builder: TestingModuleBuilder) => TestingModuleBuilder;
}

/**
 * Builds the real AppModule with the production HTTP pipeline (`configureApp`),
 * with PostgreSQL and Redis replaced by healthy stubs.
 *
 * @returns An initialized app; close it in `afterAll`/`afterEach`.
 */
export async function createTestApp(
  options: CreateTestAppOptions = {},
): Promise<NestExpressApplication> {
  @Module({ controllers: options.controllers ?? [] })
  class FixtureModule {}

  const override = options.override ?? ((builder) => builder);
  const moduleRef = await override(
    Test.createTestingModule({ imports: [AppModule, FixtureModule] })
      .overrideModule(DatabaseModule)
      .useModule(NoDatabaseModule)
      .overrideProvider(REDIS_CLIENT)
      .useValue(createRedisClientStub()),
  ).compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>({
    bodyParser: false,
  });
  configureApp(app);
  await app.init();
  return app;
}
