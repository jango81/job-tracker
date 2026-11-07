import {
  BadRequestException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host.js';
import { PostgresErrorInspector } from '@/database/postgres-error-inspector.js';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import { ProblemDetailsFilter } from '@/exceptions/problem-details.filter.js';
import { ProblemDetailsMapper } from '@/exceptions/problem-details.mapper.js';
import { HealthReportFilter } from './health-report.filter.js';

const REPORT = {
  status: 'error',
  info: {},
  error: { database: { status: 'down', message: 'Database is not reachable' } },
  details: { database: { status: 'down' } },
};

describe('HealthReportFilter', () => {
  const response = {
    headersSent: false,
    status: vi.fn(),
    type: vi.fn(),
    json: vi.fn(),
  };
  const request = { originalUrl: '/api/v1/health', id: 'req-1' };
  const host = new ExecutionContextHost([request, response]);
  const config = new ConfigService<EnvironmentVariables, true>({
    ERROR_TYPE_BASE_URL: 'https://errors.test/errors',
  });
  let warn: ReturnType<typeof vi.spyOn>;
  let filter: HealthReportFilter;

  beforeEach(() => {
    response.status.mockReturnValue(response);
    response.type.mockReturnValue(response);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    warn = vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => {});
    filter = new HealthReportFilter(
      new ProblemDetailsFilter(
        new ProblemDetailsMapper(config, new PostgresErrorInspector()),
      ),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('writes the failed Terminus report as-is with status 503', () => {
    filter.catch(new ServiceUnavailableException(REPORT), host);

    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.json).toHaveBeenCalledWith(REPORT);
  });

  it('drops members outside the report whitelist', () => {
    filter.catch(
      new ServiceUnavailableException({ ...REPORT, host: 'db.internal' }),
      host,
    );

    expect(response.json).toHaveBeenCalledWith(REPORT);
  });

  it('logs at debug level with the status only', () => {
    filter.catch(new ServiceUnavailableException(REPORT), host);

    expect(warn).toHaveBeenCalledWith('health check failed with 503');
  });

  it('answers a 503 without a report body with a problem document', () => {
    filter.catch(new ServiceUnavailableException(), host);

    expect(response.type).toHaveBeenCalledWith('application/problem+json');
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'https://errors.test/errors/service-unavailable',
      }),
    );
  });

  it('answers a non-503 HTTP exception with a problem document', () => {
    filter.catch(new BadRequestException(), host);

    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.type).toHaveBeenCalledWith('application/problem+json');
  });
});
