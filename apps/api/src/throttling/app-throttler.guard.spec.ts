import { Controller, Get } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host.js';
import type {
  ThrottlerModuleOptions,
  ThrottlerStorage,
} from '@nestjs/throttler';
import { DependencyUnavailableException } from '@/exceptions/generic/dependency-unavailable.exception.js';
import { RateLimitedException } from '@/exceptions/generic/rate-limited.exception.js';
import { HealthController } from '@/health/health.controller.js';
import { AppThrottlerGuard } from './app-throttler.guard.js';

/** What the storage returns for one counted request. */
type ThrottlerStorageRecord = Awaited<
  ReturnType<ThrottlerStorage['increment']>
>;

const OPTIONS: ThrottlerModuleOptions = {
  throttlers: [{ name: 'default', limit: 5, ttl: 60_000 }],
};
const CLIENT_IP = '203.0.113.7';
const SECONDS_LEFT = 42;

const UNDER_LIMIT: ThrottlerStorageRecord = {
  totalHits: 1,
  timeToExpire: 60,
  isBlocked: false,
  timeToBlockExpire: 0,
};
const BLOCKED: ThrottlerStorageRecord = {
  totalHits: 6,
  timeToExpire: 30,
  isBlocked: true,
  timeToBlockExpire: SECONDS_LEFT,
};

/** A throttled fixture route. */
@Controller('fixture')
class FixtureController {
  @Get()
  limited(): void {}
}

/** Builds the execution context of a request to the `methodName` route of `controller`. */
function buildContext(
  controller: new (...args: never[]) => object,
  methodName: string,
): ExecutionContextHost {
  const handler: unknown = Reflect.get(controller.prototype, methodName);
  if (typeof handler !== 'function') {
    throw new Error(`${controller.name} has no method ${methodName}`);
  }
  const request = { ip: CLIENT_IP, headers: {} };
  const response = { header: vi.fn() };
  return new ExecutionContextHost([request, response], controller, handler);
}

describe('AppThrottlerGuard.canActivate', () => {
  let increment: ReturnType<typeof vi.fn<ThrottlerStorage['increment']>>;
  let guard: AppThrottlerGuard;

  beforeEach(async () => {
    increment = vi.fn<ThrottlerStorage['increment']>();
    guard = new AppThrottlerGuard(OPTIONS, { increment }, new Reflector());
    await guard.onModuleInit();
  });

  it('lets a request under the limit through', async () => {
    increment.mockResolvedValue(UNDER_LIMIT);

    const allowed = await guard.canActivate(
      buildContext(FixtureController, 'limited'),
    );

    expect(allowed).toBe(true);
  });

  it('throws RateLimitedException with the seconds left when the client is blocked', async () => {
    increment.mockResolvedValue(BLOCKED);

    const check = guard.canActivate(buildContext(FixtureController, 'limited'));

    await expect(check).rejects.toBeInstanceOf(RateLimitedException);
    await expect(check).rejects.toMatchObject({
      retryAfterSeconds: SECONDS_LEFT,
    });
  });

  it('fails closed with DependencyUnavailableException when the storage fails', async () => {
    const storageError = new Error('connect ECONNREFUSED 127.0.0.1:6379');
    increment.mockRejectedValue(storageError);

    const check = guard.canActivate(buildContext(FixtureController, 'limited'));

    await expect(check).rejects.toBeInstanceOf(DependencyUnavailableException);
    await expect(check).rejects.toMatchObject({ cause: storageError });
  });

  it('does not count health checks', async () => {
    increment.mockRejectedValue(new Error('storage must not be called'));

    const allowed = await guard.canActivate(
      buildContext(HealthController, 'check'),
    );

    expect(allowed).toBe(true);
  });
});
