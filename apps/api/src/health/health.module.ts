import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { ErrorCodeReader } from '@/common/error-code-reader.js';
import { DatabaseModule } from '@/database/database.module.js';
import { ExceptionsModule } from '@/exceptions/exceptions.module.js';
import { DatabaseHealthIndicator } from './database.health.js';
import { HealthController } from './health.controller.js';
import { RedisHealthIndicator } from './redis.health.js';

/** `GET /api/v1/health`: PostgreSQL and Redis status. */
@Module({
  imports: [TerminusModule, ExceptionsModule, DatabaseModule],
  controllers: [HealthController],
  providers: [DatabaseHealthIndicator, RedisHealthIndicator, ErrorCodeReader],
})
export class HealthModule {}
