import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QueryFailedError } from 'typeorm';
import { PostgresErrorInspector } from '@/database/postgres-error-inspector.js';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import { DomainException } from './domain.exception.js';
import { ErrorType } from './enums/error-type.enum.js';
import { DependencyUnavailableException } from './generic/dependency-unavailable.exception.js';
import { RateLimitedException } from './generic/rate-limited.exception.js';
import { ResourceConflictException } from './generic/resource-conflict.exception.js';
import { ResourceNotFoundException } from './generic/resource-not-found.exception.js';
import { RequestValidationException } from './generic/request-validation.exception.js';
import type { MappedRequest } from './interfaces/mapped-request.interface.js';
import { ProblemDetailsMapper } from './problem-details.mapper.js';

const RETRY_AFTER_SECONDS = 42;

/**
 * Types whose exceptions always pass their own detail, so they need no default one.
 * `application-not-found` is raised only by `ApplicationNotFoundException`, which
 * always sets `No application with the given id exists.`.
 */
const TYPES_WITH_OWN_DETAIL: readonly ErrorType[] = [
  ErrorType.APPLICATION_NOT_FOUND,
];

/** Types that can reach the mapper without a detail of their own. */
const TYPES_NEEDING_DEFAULT_DETAIL = Object.values(ErrorType).filter(
  (type) => !TYPES_WITH_OWN_DETAIL.includes(type),
);

/** A domain exception of any type that carries no detail. */
class DetailFreeException extends DomainException {
  constructor(readonly errorType: ErrorType) {
    super();
  }
}

const REQUEST: MappedRequest = {
  originalUrl: '/api/v1/applications/42?token=abc',
  id: 'request-1',
};

const mapper = new ProblemDetailsMapper(
  new ConfigService<EnvironmentVariables, true>({
    ERROR_TYPE_BASE_URL: 'https://errors.test/errors',
  }),
  new PostgresErrorInspector(),
);

/** Builds a TypeORM error that wraps a driver error with the given code. */
function buildQueryFailedError(code: string): QueryFailedError {
  return new QueryFailedError(
    'SELECT secret_column FROM secret_table',
    [],
    Object.assign(new Error('relation secret_table broke'), { code }),
  );
}

/** Builds an error shaped like the ones the body parser (http-errors) raises. */
function buildMiddlewareError(status: number, type: string): Error {
  return Object.assign(new Error('raw parser message'), { status, type });
}

describe('ProblemDetailsMapper.map', () => {
  it('maps a domain exception to its catalog type and keeps its detail', () => {
    const exception = new ResourceNotFoundException('Nothing here.');

    const problem = mapper.map(exception, REQUEST);

    expect(problem).toEqual({
      type: 'https://errors.test/errors/resource-not-found',
      title: 'Resource not found',
      status: 404,
      detail: 'Nothing here.',
      instance: '/api/v1/applications/42',
      requestId: 'request-1',
    });
  });

  it('maps a resource conflict exception to conflict', () => {
    const problem = mapper.map(new ResourceConflictException(), REQUEST);

    expect(problem).toMatchObject({
      type: 'https://errors.test/errors/conflict',
      status: 409,
    });
  });

  it('maps a request validation exception to validation-error with its field list', () => {
    const exception = new RequestValidationException([
      { pointer: '#/company', detail: 'company must be a string' },
    ]);

    const problem = mapper.map(exception, REQUEST);

    expect(problem).toMatchObject({
      type: 'https://errors.test/errors/validation-error',
      status: 400,
      errors: [{ pointer: '#/company', detail: 'company must be a string' }],
    });
  });

  it('maps a Nest NotFoundException to resource-not-found without its message', () => {
    const problem = mapper.map(
      new NotFoundException('Cannot GET /secret'),
      REQUEST,
    );

    expect(problem.type).toBe('https://errors.test/errors/resource-not-found');
    expect(JSON.stringify(problem)).not.toContain('Cannot GET');
  });

  it('maps a Nest BadRequestException to validation-error', () => {
    const problem = mapper.map(
      new BadRequestException('Unexpected token'),
      REQUEST,
    );

    expect(problem).toMatchObject({ status: 400 });
    expect(problem.type).toBe('https://errors.test/errors/validation-error');
  });

  it('maps a Nest ServiceUnavailableException to service-unavailable', () => {
    const problem = mapper.map(new ServiceUnavailableException(), REQUEST);

    expect(problem.status).toBe(503);
  });

  it('maps a body parser entity.too.large error to payload-too-large', () => {
    const problem = mapper.map(
      buildMiddlewareError(413, 'entity.too.large'),
      REQUEST,
    );

    expect(problem).toMatchObject({
      type: 'https://errors.test/errors/payload-too-large',
      status: 413,
    });
  });

  it('maps another body parser client error to validation-error', () => {
    const problem = mapper.map(
      buildMiddlewareError(415, 'encoding.unsupported'),
      REQUEST,
    );

    expect(problem.status).toBe(400);
  });

  it('maps an exposed http-errors client error without a type to validation-error', () => {
    const error = Object.assign(new Error('Failed to decode param'), {
      status: 400,
      expose: true,
    });

    const problem = mapper.map(error, REQUEST);

    expect(problem.status).toBe(400);
  });

  it('maps a PostgreSQL unique violation to conflict without leaking SQL', () => {
    const problem = mapper.map(buildQueryFailedError('23505'), REQUEST);

    expect(problem).toMatchObject({
      type: 'https://errors.test/errors/conflict',
      status: 409,
    });
    expect(JSON.stringify(problem)).not.toContain('secret');
  });

  it.each(['08006', '57P01', 'ECONNREFUSED', 'ETIMEDOUT'])(
    'maps the database connection error code %s to service-unavailable',
    (code) => {
      const problem = mapper.map(buildQueryFailedError(code), REQUEST);

      expect(problem).toMatchObject({
        type: 'https://errors.test/errors/service-unavailable',
        status: 503,
      });
    },
  );

  it('maps a plain connection error from the driver to service-unavailable', () => {
    const error = Object.assign(new Error('connect ECONNREFUSED 10.0.0.5'), {
      code: 'ECONNREFUSED',
    });

    const problem = mapper.map(error, REQUEST);

    expect(problem.status).toBe(503);
    expect(JSON.stringify(problem)).not.toContain('10.0.0.5');
  });

  it('maps an unknown error to internal-error without its message or stack', () => {
    const error = new Error('password=hunter2 failed in /srv/app/secret.ts');

    const problem = mapper.map(error, REQUEST);

    expect(problem).toEqual({
      type: 'https://errors.test/errors/internal-error',
      title: 'Internal server error',
      status: 500,
      detail: 'An unexpected error occurred.',
      instance: '/api/v1/applications/42',
      requestId: 'request-1',
    });
  });

  it('maps a non-Error thrown value to internal-error', () => {
    const problem = mapper.map('boom', REQUEST);

    expect(problem.type).toBe(
      `https://errors.test/errors/${ErrorType.INTERNAL_ERROR}`,
    );
  });

  it('does not trust a status property on an error without a body parser type', () => {
    const upstream = Object.assign(new Error('upstream failed'), {
      status: 404,
    });

    const problem = mapper.map(upstream, REQUEST);

    expect(problem.status).toBe(500);
  });

  it('maps a rate-limited exception to rate-limited with retryAfterSeconds', () => {
    const exception = new RateLimitedException(RETRY_AFTER_SECONDS);

    const problem = mapper.map(exception, REQUEST);

    expect(problem).toEqual({
      type: 'https://errors.test/errors/rate-limited',
      title: 'Too many requests',
      status: 429,
      detail: 'Too many requests. Try again later.',
      instance: '/api/v1/applications/42',
      requestId: 'request-1',
      retryAfterSeconds: RETRY_AFTER_SECONDS,
    });
  });

  it('maps a 429 HttpException to rate-limited without retryAfterSeconds', () => {
    const exception = new HttpException(
      'ThrottlerException: Too Many Requests',
      HttpStatus.TOO_MANY_REQUESTS,
    );

    const problem = mapper.map(exception, REQUEST);

    expect(problem.type).toBe('https://errors.test/errors/rate-limited');
    expect(problem).not.toHaveProperty('retryAfterSeconds');
  });

  it('maps a Nest UnauthorizedException to unauthenticated with the default detail', () => {
    const problem = mapper.map(
      new UnauthorizedException('jwt malformed'),
      REQUEST,
    );

    expect(problem).toMatchObject({
      type: 'https://errors.test/errors/unauthenticated',
      status: 401,
      detail: 'Authentication is required.',
    });
  });

  it('maps a dependency-unavailable exception to service-unavailable without its cause', () => {
    const exception = new DependencyUnavailableException(undefined, {
      cause: new Error('connect ECONNREFUSED 10.0.0.5:6379'),
    });

    const problem = mapper.map(exception, REQUEST);

    expect(problem).toMatchObject({
      type: 'https://errors.test/errors/service-unavailable',
      status: 503,
      detail: 'A required service is temporarily unavailable.',
    });
    expect(JSON.stringify(problem)).not.toContain('ECONNREFUSED');
  });

  it('maps a Nest ForbiddenException to forbidden with the default detail', () => {
    const problem = mapper.map(
      new ForbiddenException('admin role required'),
      REQUEST,
    );

    expect(problem).toMatchObject({
      type: 'https://errors.test/errors/forbidden',
      status: 403,
      detail: 'You are not allowed to perform this action.',
    });
    expect(JSON.stringify(problem)).not.toContain('admin role');
  });

  it.each(TYPES_NEEDING_DEFAULT_DETAIL)(
    'gives a %s problem without its own detail a default detail',
    (type) => {
      const problem = mapper.map(new DetailFreeException(type), REQUEST);

      expect(problem.detail).toMatch(/\S/);
    },
  );
});
