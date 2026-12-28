import { Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host.js';
import { PostgresErrorInspector } from '@/database/postgres-error-inspector.js';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import { ClientDisconnectedError } from '../common/cancellation/client-disconnected.error.js';
import { RateLimitedException } from './generic/rate-limited.exception.js';
import { ProblemDetailsFilter } from './problem-details.filter.js';
import { ProblemDetailsMapper } from './problem-details.mapper.js';

const TYPE_BASE_URL = 'https://errors.test/errors';
const RETRY_AFTER_SECONDS = 30;
const SECRET_MESSAGE = 'password=hunter2 in SELECT secret FROM t';

interface FakeResponse {
  headersSent: boolean;
  status: ReturnType<typeof vi.fn>;
  type: ReturnType<typeof vi.fn>;
  json: ReturnType<typeof vi.fn>;
  setHeader: ReturnType<typeof vi.fn>;
}

/** Builds a chainable Express response double. */
function buildResponse(headersSent = false): FakeResponse {
  const response: FakeResponse = {
    headersSent,
    status: vi.fn(),
    type: vi.fn(),
    json: vi.fn(),
    setHeader: vi.fn(),
  };
  response.status.mockReturnValue(response);
  response.type.mockReturnValue(response);
  return response;
}

/** Builds an ArgumentsHost for a request with the given URL and id. */
function buildHost(
  response: FakeResponse,
  url: string,
  id: unknown = 'req-1',
): ExecutionContextHost {
  return new ExecutionContextHost([{ originalUrl: url, id }, response]);
}

describe('ProblemDetailsFilter', () => {
  const config = new ConfigService<EnvironmentVariables, true>({
    ERROR_TYPE_BASE_URL: TYPE_BASE_URL,
  });
  let filter: ProblemDetailsFilter;
  let logError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    filter = new ProblemDetailsFilter(
      new ProblemDetailsMapper(config, new PostgresErrorInspector()),
    );
    logError = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('logs a 5xx once with the error object and the request context', () => {
    const response = buildResponse();
    const error = new Error(SECRET_MESSAGE);

    filter.catch(error, buildHost(response, '/api/v1/x'));

    expect(logError).toHaveBeenCalledTimes(1);
    expect(logError.mock.calls[0][0]).toMatchObject({
      err: error,
      status: 500,
      requestId: 'req-1',
      instance: '/api/v1/x',
    });
  });

  it('does not put the exception message into the response', () => {
    const response = buildResponse();

    filter.catch(new Error(SECRET_MESSAGE), buildHost(response, '/api/v1/x'));

    expect(JSON.stringify(response.json.mock.calls)).not.toContain('hunter2');
  });

  it('does not log a 4xx as an error', () => {
    const response = buildResponse();

    filter.catch(new NotFoundException(), buildHost(response, '/api/v1/x'));

    expect(logError).not.toHaveBeenCalled();
    expect(response.status).toHaveBeenCalledWith(404);
  });

  it('strips the query string from instance', () => {
    const response = buildResponse();

    filter.catch(
      new NotFoundException(),
      buildHost(response, '/api/v1/x?token=abc'),
    );

    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({ instance: '/api/v1/x' }),
    );
  });

  it('falls back to "unknown" when the request has no string id', () => {
    const response = buildResponse();

    filter.catch(
      new NotFoundException(),
      buildHost(response, '/api/v1/x', null),
    );

    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({ requestId: 'unknown' }),
    );
  });

  it('writes nothing when the headers were already sent', () => {
    const response = buildResponse(true);

    filter.catch(new Error('late'), buildHost(response, '/api/v1/x'));

    expect(response.json).not.toHaveBeenCalled();
  });

  it('writes nothing and logs nothing when the client disconnected', () => {
    const response = buildResponse();

    filter.catch(
      new ClientDisconnectedError(),
      buildHost(response, '/api/v1/applications/extract'),
    );

    expect(response.status).not.toHaveBeenCalled();
    expect(response.json).not.toHaveBeenCalled();
    expect(logError).not.toHaveBeenCalled();
  });

  it('still sends the problem document when logging throws', () => {
    logError.mockImplementation(() => {
      throw new Error('logger down');
    });
    const response = buildResponse();

    filter.catch(new Error('boom'), buildHost(response, '/api/v1/x'));

    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.json).toHaveBeenCalledTimes(1);
  });

  it('sets the Retry-After header from a rate-limited problem', () => {
    const response = buildResponse();

    filter.catch(
      new RateLimitedException(RETRY_AFTER_SECONDS),
      buildHost(response, '/api/v1/auth/login'),
    );

    expect(response.setHeader).toHaveBeenCalledWith('Retry-After', '30');
    expect(response.status).toHaveBeenCalledWith(429);
  });

  it('sets no Retry-After header for other problems', () => {
    const response = buildResponse();

    filter.catch(new NotFoundException(), buildHost(response, '/api/v1/x'));

    expect(response.setHeader).not.toHaveBeenCalled();
  });
});
