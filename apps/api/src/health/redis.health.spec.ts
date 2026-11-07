import { Logger } from '@nestjs/common';
import { HealthIndicatorService } from '@nestjs/terminus';
import type { MockInstance } from 'vitest';
import {
  HEALTH_CHECK_TIMEOUT_MS,
  REDIS_DOWN_MESSAGE,
} from '@/common/constants.js';
import type { RedisPingClient } from '@/common/types.js';
import { RedisHealthIndicator } from './redis.health.js';

const KEY = 'redis';

describe('RedisHealthIndicator.isHealthy', () => {
  let ping: ReturnType<typeof vi.fn<() => Promise<'PONG'>>>;
  let warn: MockInstance<Logger['warn']>;
  let indicator: RedisHealthIndicator;

  beforeEach(() => {
    warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    ping = vi.fn<() => Promise<'PONG'>>();
    const client: RedisPingClient = { ping };
    indicator = new RedisHealthIndicator(client, new HealthIndicatorService());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('reports up when Redis answers PONG', async () => {
    ping.mockResolvedValue('PONG');

    const result = await indicator.isHealthy(KEY);

    expect(result).toEqual({ redis: { status: 'up' } });
  });

  it('reports down with only the generic message when the ping rejects', async () => {
    ping.mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.5:6379'));

    const result = await indicator.isHealthy(KEY);

    expect(result).toEqual({
      redis: { status: 'down', message: REDIS_DOWN_MESSAGE },
    });
  });

  it('reports down when the ping does not answer within the timeout', async () => {
    vi.useFakeTimers();
    ping.mockReturnValue(new Promise<'PONG'>(() => undefined));

    const pending = indicator.isHealthy(KEY);
    await vi.advanceTimersByTimeAsync(HEALTH_CHECK_TIMEOUT_MS);

    await expect(pending).resolves.toEqual({
      redis: { status: 'down', message: REDIS_DOWN_MESSAGE },
    });
  });

  it('puts only the fixed message into the report, never the error text', async () => {
    ping.mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.5:6379'));

    const result = await indicator.isHealthy(KEY);

    expect(
      Object.values(result.redis).toSorted((a, b) => a.localeCompare(b)),
    ).toEqual(
      ['down', REDIS_DOWN_MESSAGE].toSorted((a, b) => a.localeCompare(b)),
    );
  });

  it('logs the error code at WARN without the host or port', async () => {
    ping.mockRejectedValue(
      Object.assign(new Error('connect ECONNREFUSED 10.0.0.5:6379'), {
        code: 'ECONNREFUSED',
      }),
    );

    await indicator.isHealthy(KEY);

    expect(warn).toHaveBeenCalledWith({
      msg: 'redis health check failed',
      errorCode: 'ECONNREFUSED',
    });
  });

  it('logs a timeout at WARN with the unknown error code', async () => {
    vi.useFakeTimers();
    ping.mockReturnValue(new Promise<'PONG'>(() => undefined));

    const pending = indicator.isHealthy(KEY);
    await vi.advanceTimersByTimeAsync(HEALTH_CHECK_TIMEOUT_MS);
    await pending;

    expect(warn).toHaveBeenCalledWith({
      msg: 'redis health check failed',
      errorCode: 'UNKNOWN',
    });
  });
});
