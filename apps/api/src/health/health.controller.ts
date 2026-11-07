import { Controller, Get, UseFilters } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import {
  HealthCheck,
  HealthCheckService,
  type HealthCheckResult,
} from '@nestjs/terminus';
import { API_VERSION, HEALTH_ROUTE } from '@/common/constants.js';
import { Public } from '@/common/decorators/public.decorator.js';
import { HealthReportFilter } from './health-report.filter.js';
import { DatabaseHealthIndicator } from './database.health.js';
import { RedisHealthIndicator } from './redis.health.js';

/**
 * Liveness and dependency status for load balancers, Docker and monitoring. Not rate
 * limited: probes poll it, and it must still answer while Redis (the counter store) is down.
 * Public: probes have no access token.
 */
@ApiTags('health')
@Public()
@SkipThrottle()
@UseFilters(HealthReportFilter)
@Controller({ path: HEALTH_ROUTE, version: API_VERSION })
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly database: DatabaseHealthIndicator,
    private readonly redis: RedisHealthIndicator,
  ) {}

  @Get()
  @HealthCheck()
  @ApiOperation({
    summary: 'Check API health',
    description:
      'Returns 200 when PostgreSQL and Redis respond, 503 when any of them is down.',
  })
  check(): Promise<HealthCheckResult> {
    return this.health.check([
      () => this.database.isHealthy('database'),
      () => this.redis.isHealthy('redis'),
    ]);
  }
}
