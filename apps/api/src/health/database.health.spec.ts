import { Logger } from '@nestjs/common';
import { HealthIndicatorService } from '@nestjs/terminus';
import type { MockInstance } from 'vitest';
import {
  DATABASE_DOWN_MESSAGE,
  HEALTH_CHECK_TIMEOUT_MS,
} from '@/common/constants.js';
import type { DatabaseQueryClient } from '@/common/types.js';
import { DatabaseHealthIndicator } from './database.health.js';

const KEY = 'database';
const SELECT_ONE_RESULT = [{ '?column?': 1 }];

/** Builds the error pg raises when the server refuses the connection. */
function buildConnectionRefusedError(): Error & { code: string } {
  return Object.assign(new Error('connect ECONNREFUSED 10.0.0.5:5432'), {
    code: 'ECONNREFUSED',
  });
}

describe('DatabaseHealthIndicator.isHealthy', () => {
  let query: ReturnType<typeof vi.fn<(sql: string) => Promise<unknown>>>;
  let warn: MockInstance<Logger['warn']>;
  let indicator: DatabaseHealthIndicator;

  beforeEach(() => {
    warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    query = vi.fn<(sql: string) => Promise<unknown>>();
    const dataSource: DatabaseQueryClient = { query };
    indicator = new DatabaseHealthIndicator(
      dataSource,
      new HealthIndicatorService(),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('reports up when SELECT 1 succeeds', async () => {
    query.mockResolvedValue(SELECT_ONE_RESULT);

    const result = await indicator.isHealthy(KEY);

    expect(result).toEqual({ database: { status: 'up' } });
  });

  it('reports down with only the generic message when the query rejects', async () => {
    query.mockRejectedValue(buildConnectionRefusedError());

    const result = await indicator.isHealthy(KEY);

    expect(result).toEqual({
      database: { status: 'down', message: DATABASE_DOWN_MESSAGE },
    });
  });

  it('puts only the fixed message into the report, never the error text', async () => {
    query.mockRejectedValue(buildConnectionRefusedError());

    const result = await indicator.isHealthy(KEY);

    expect(
      Object.values(result.database).toSorted((a, b) => a.localeCompare(b)),
    ).toEqual(
      ['down', DATABASE_DOWN_MESSAGE].toSorted((a, b) => a.localeCompare(b)),
    );
  });

  it('logs the error code at WARN without the host or port', async () => {
    query.mockRejectedValue(buildConnectionRefusedError());

    await indicator.isHealthy(KEY);

    expect(warn).toHaveBeenCalledWith({
      msg: 'database health check failed',
      errorCode: 'ECONNREFUSED',
    });
  });

  it('reports down when the query does not answer within the timeout', async () => {
    vi.useFakeTimers();
    query.mockReturnValue(new Promise<unknown>(() => undefined));

    const pending = indicator.isHealthy(KEY);
    await vi.advanceTimersByTimeAsync(HEALTH_CHECK_TIMEOUT_MS);

    await expect(pending).resolves.toEqual({
      database: { status: 'down', message: DATABASE_DOWN_MESSAGE },
    });
  });
});
