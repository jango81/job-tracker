import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import { ErrorCodeReader } from '@/common/utils/error-code-reader.js';
import { PostgresErrorInspector } from './postgres-error-inspector.js';
import { buildTypeOrmOptions } from './typeorm.options.js';

/** Connection attempts at boot before the app gives up. */
const DATABASE_CONNECT_RETRY_ATTEMPTS = 3;

/** Delay between connection attempts at boot, in milliseconds. */
const DATABASE_CONNECT_RETRY_DELAY_MS = 1000;

/**
 * PostgreSQL connection through TypeORM. At boot the connection is retried
 * `DATABASE_CONNECT_RETRY_ATTEMPTS` times, `DATABASE_CONNECT_RETRY_DELAY_MS` apart;
 * if it still fails, the app does not start. It also provides `PostgresErrorInspector`.
 *
 * Entities registered with `TypeOrmModule.forFeature` are loaded automatically, so the
 * app also finds them when it runs from TypeScript sources (e2e tests), where the
 * compiled `*.entity.js` glob of the shared options matches nothing.
 */
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>) => ({
        ...buildTypeOrmOptions({
          POSTGRES_HOST: config.get('POSTGRES_HOST', { infer: true }),
          POSTGRES_PORT: config.get('POSTGRES_PORT', { infer: true }),
          POSTGRES_USER: config.get('POSTGRES_USER', { infer: true }),
          POSTGRES_PASSWORD: config.get('POSTGRES_PASSWORD', { infer: true }),
          POSTGRES_DB: config.get('POSTGRES_DB', { infer: true }),
          POSTGRES_TLS: config.get('POSTGRES_TLS', { infer: true }),
        }),
        autoLoadEntities: true,
        retryAttempts: DATABASE_CONNECT_RETRY_ATTEMPTS,
        retryDelay: DATABASE_CONNECT_RETRY_DELAY_MS,
      }),
    }),
  ],
  providers: [PostgresErrorInspector, ErrorCodeReader],
  exports: [PostgresErrorInspector],
})
export class DatabaseModule {}
