import { Controller, Get, UseFilters } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import {
  HealthCheck,
  HealthCheckService,
  type HealthCheckResult,
} from '@nestjs/terminus';
import {
  API_VERSION,
  HEALTH_LIVE_SEGMENT,
  HEALTH_ROUTE,
} from '@/common/constants.js';
import { Public } from '@/common/decorators/public.decorator.js';
import { LivenessResponseDto } from './dto/liveness-response.dto.js';
import { HealthReportFilter } from './health-report.filter.js';
import { DatabaseHealthIndicator } from './database.health.js';
import { RedisHealthIndicator } from './redis.health.js';

/**
 * Health endpoints. Public and not rate limited: probes have no access token and poll
 * often, and both routes must answer while Redis (the counter store) is down.
 *
 * - `GET /health/live` is the liveness probe. It checks only that the process serves
 *   HTTP and touches no dependency. Use it for the platform health check (Render) and for
 *   a client that waits for a sleeping API to wake up: polling it never loads PostgreSQL
 *   or Redis, and a database outage never makes the host restart the API.
 * - `GET /health` is the readiness report. It pings PostgreSQL and Redis and returns 503
 *   when either is down. Use it for monitoring and the Docker HEALTHCHECK, not for
 *   frequent platform probes, because each call touches both dependencies.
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

  /**
   * Readiness report with the status of PostgreSQL and Redis.
   *
   * @returns The Terminus report; it is the body of both the 200 and the 503 response.
   */
  @Get()
  @HealthCheck()
  @ApiOperation({
    summary: 'Check API health',
    description:
      'Returns 200 when PostgreSQL and Redis respond, 503 when any of them is down. Touches both dependencies on every call.',
  })
  check(): Promise<HealthCheckResult> {
    return this.health.check([
      () => this.database.isHealthy('database'),
      () => this.redis.isHealthy('redis'),
    ]);
  }

  /**
   * Liveness probe. Answers 200 whenever the process serves HTTP, regardless of the
   * state of PostgreSQL or Redis.
   *
   * @returns A fixed `ok` status.
   */
  @Get(HEALTH_LIVE_SEGMENT)
  @ApiOperation({
    summary: 'Check that the API process is alive',
    description:
      'Returns 200 with `ok` while the process serves HTTP. Does not check PostgreSQL or Redis.',
  })
  @ApiOkResponse({ type: LivenessResponseDto })
  live(): LivenessResponseDto {
    return { status: 'ok' };
  }
}
