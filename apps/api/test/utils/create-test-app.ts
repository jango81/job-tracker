import { Module, type Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { AppModule } from '@/app.module.js';
import { configureApp } from '@/app.setup.js';

export interface CreateTestAppOptions {
  /** Extra controllers (test fixtures) mounted next to the real ones. */
  controllers?: Type[];
  /** Further overrides, for example stubbed health indicators. */
  override?: (builder: TestingModuleBuilder) => TestingModuleBuilder;
}

/**
 * Builds the real AppModule with the production HTTP pipeline (`configureApp`),
 * connected to the real PostgreSQL e2e database and Redis test database
 * (see `vitest.config.e2e.ts`). Reset their state with `TestInfrastructure`.
 *
 * Configuration is read by the real `ConfigModule` when `AppModule` is first imported,
 * so the origin secret of a suite is set through `process.env` before the import (see
 * `origin-secret.e2e-spec.ts`), not through an override.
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
    Test.createTestingModule({ imports: [AppModule, FixtureModule] }),
  ).compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>({
    bodyParser: false,
  });
  configureApp(app);
  await app.init();
  return app;
}
