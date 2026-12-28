import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ApplicationsModule } from './applications/applications.module.js';
import { AuthModule } from './auth/auth.module.js';
import { BoardModule } from './board/board.module.js';
import { OriginSecretModule } from './common/middleware/origin-secret.module.js';
import { Environment } from './common/enums/environment.enum.js';
import { validateEnv } from './config/env.validation.js';
import { DatabaseModule } from './database/database.module.js';
import { ExceptionsModule } from './exceptions/exceptions.module.js';
import { HealthModule } from './health/health.module.js';
import { LoggingModule } from './logging/logging.module.js';
import { RedisModule } from './redis/redis.module.js';
import { ThrottlingModule } from './throttling/throttling.module.js';
import { UsersModule } from './users/users.module.js';
import { VacancyExtractionModule } from './vacancy-extraction/vacancy-extraction.module.js';

// Awaited at module load so invalid environment variables make importing this file
// (and therefore booting the app) fail immediately with a clear message.
const configModule = await ConfigModule.forRoot({
  isGlobal: true,
  cache: true,
  validate: validateEnv,
  ignoreEnvFile: process.env.NODE_ENV === Environment.TEST,
});

@Module({
  imports: [
    configModule,
    LoggingModule,
    ExceptionsModule,
    OriginSecretModule,
    DatabaseModule,
    RedisModule,
    HealthModule,
    UsersModule,
    ThrottlingModule,
    AuthModule,
    ApplicationsModule,
    BoardModule,
    VacancyExtractionModule,
  ],
})
export class AppModule {}
