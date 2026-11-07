import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppThrottlerGuard } from './app-throttler.guard.js';
import { ThrottlerConfigFactory } from './throttler-config.factory.js';

/**
 * Redis-backed rate limiting for every route. Routes tighten the limit with
 * `@Throttle({ default: ... })` (see `throttling.constants.ts`) or opt out with
 * `@SkipThrottle()`. Import it before `AuthModule`, so rate limiting runs before
 * authentication.
 */
@Module({
  imports: [ThrottlerModule.forRootAsync({ useClass: ThrottlerConfigFactory })],
  providers: [{ provide: APP_GUARD, useClass: AppThrottlerGuard }],
})
export class ThrottlingModule {}
