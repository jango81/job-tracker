import { Module, type Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { AppModule } from '@/app.module.js';
import { configureApp } from '@/app.setup.js';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import { OriginSecretPolicy } from '@/common/middleware/origin-secret.policy.js';

export interface CreateTestAppOptions {
  /** Extra controllers (test fixtures) mounted next to the real ones. */
  controllers?: Type[];
  /** Further overrides, for example stubbed health indicators. */
  override?: (builder: TestingModuleBuilder) => TestingModuleBuilder;
  /**
   * Origin secret of the trusted proxy. Left out, the check is off, as in local and CI
   * runs. Set, the policy is built from this value instead of `process.env`.
   */
  originSecret?: string;
}

/**
 * Builds the real AppModule with the production HTTP pipeline (`configureApp`),
 * connected to the real PostgreSQL e2e database and Redis test database
 * (see `vitest.config.e2e.ts`). Reset their state with `TestInfrastructure`.
 *
 * @returns An initialized app; close it in `afterAll`/`afterEach`.
 */
export async function createTestApp(
  options: CreateTestAppOptions = {},
): Promise<NestExpressApplication> {
  @Module({ controllers: options.controllers ?? [] })
  class FixtureModule {}

  const override = options.override ?? ((builder) => builder);
  const withOriginSecret = (
    builder: TestingModuleBuilder,
  ): TestingModuleBuilder =>
    options.originSecret === undefined
      ? builder
      : builder.overrideProvider(OriginSecretPolicy).useValue(
          new OriginSecretPolicy(
            new ConfigService<EnvironmentVariables, true>({
              ORIGIN_SECRET: options.originSecret,
            }),
          ),
        );
  const moduleRef = await override(
    withOriginSecret(
      Test.createTestingModule({ imports: [AppModule, FixtureModule] }),
    ),
  ).compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>({
    bodyParser: false,
  });
  configureApp(app);
  await app.init();
  return app;
}
