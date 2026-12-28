import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PostgresErrorInspector } from '@/database/postgres-error-inspector.js';
import type { EnvironmentVariables } from '@/config/env.validation.js';
import { DomainException } from './domain.exception.js';
import { ErrorType } from './enums/error-type.enum.js';
import { ERROR_TYPES } from './error-types.js';
import { RateLimitedException } from './generic/rate-limited.exception.js';
import { RequestValidationException } from './generic/request-validation.exception.js';
import type { Classification } from './interfaces/classification.interface.js';
import type { MappedRequest } from './interfaces/mapped-request.interface.js';
import type { ProblemDetails } from './interfaces/problem-details.interface.js';

/**
 * Maps any thrown value to an RFC 9457 problem document. It does no I/O and no
 * logging. The message and stack of an exception are never copied into the result,
 * because they may contain SQL, paths or user data; clients get the catalog title and
 * a fixed detail.
 */
@Injectable()
export class ProblemDetailsMapper {
  /**
   * Default details that are safe to show; they never include exception messages.
   * Every type has one except `application-not-found`, whose only exception always
   * carries its own detail.
   */
  private static readonly ERROR_DETAILS: Partial<Record<ErrorType, string>> = {
    [ErrorType.VALIDATION_ERROR]: 'The request is malformed or invalid.',
    [ErrorType.UNAUTHENTICATED]: 'Authentication is required.',
    [ErrorType.FORBIDDEN]: 'You are not allowed to perform this action.',
    [ErrorType.RESOURCE_NOT_FOUND]: 'The requested resource does not exist.',
    [ErrorType.CONFLICT]: 'The request conflicts with existing data.',
    [ErrorType.PAYLOAD_TOO_LARGE]: 'The request body exceeds the allowed size.',
    [ErrorType.RATE_LIMITED]: 'Too many requests. Try again later.',
    [ErrorType.INTERNAL_ERROR]: 'An unexpected error occurred.',
    [ErrorType.SERVICE_UNAVAILABLE]:
      'A required service is temporarily unavailable.',
    [ErrorType.VACANCY_PAGE_UNAVAILABLE]: 'The vacancy page could not be read.',
    [ErrorType.VACANCY_NOT_RECOGNIZED]:
      'No single vacancy was found on the page.',
  };

  /** HTTP statuses that map to a catalog type; the generic type wins on a shared status. */
  private static readonly STATUS_TO_ERROR_TYPE = new Map<number, ErrorType>([
    [HttpStatus.BAD_REQUEST, ErrorType.VALIDATION_ERROR],
    [HttpStatus.UNAUTHORIZED, ErrorType.UNAUTHENTICATED],
    [HttpStatus.FORBIDDEN, ErrorType.FORBIDDEN],
    [HttpStatus.NOT_FOUND, ErrorType.RESOURCE_NOT_FOUND],
    [HttpStatus.CONFLICT, ErrorType.CONFLICT],
    [HttpStatus.PAYLOAD_TOO_LARGE, ErrorType.PAYLOAD_TOO_LARGE],
    [HttpStatus.TOO_MANY_REQUESTS, ErrorType.RATE_LIMITED],
    [HttpStatus.SERVICE_UNAVAILABLE, ErrorType.SERVICE_UNAVAILABLE],
    [HttpStatus.BAD_GATEWAY, ErrorType.SERVICE_UNAVAILABLE],
    [HttpStatus.GATEWAY_TIMEOUT, ErrorType.SERVICE_UNAVAILABLE],
  ]);

  /** Fallback when the request id middleware did not run (not expected). */
  private static readonly UNKNOWN_REQUEST_ID = 'unknown';

  constructor(
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly databaseErrors: PostgresErrorInspector,
  ) {}

  /**
   * Builds the problem document for a failed request.
   *
   * @param exception - The thrown value.
   * @param request - The failed request; its path becomes `instance` and its id `requestId`.
   * @returns The problem document to send.
   */
  map(exception: unknown, request: MappedRequest): ProblemDetails {
    const { type, detail } = this.classify(exception);
    const { status, title } = ERROR_TYPES[type];

    const problem: ProblemDetails = {
      type: `${this.config.get('ERROR_TYPE_BASE_URL', { infer: true })}/${type}`,
      title,
      status,
      detail: detail ?? ProblemDetailsMapper.ERROR_DETAILS[type],
      // The query string is left out: it may carry personal data.
      instance: request.originalUrl.split('?')[0],
      requestId:
        typeof request.id === 'string'
          ? request.id
          : ProblemDetailsMapper.UNKNOWN_REQUEST_ID,
    };
    if (exception instanceof RequestValidationException) {
      problem.errors = exception.errors;
    }
    if (exception instanceof RateLimitedException) {
      problem.retryAfterSeconds = exception.retryAfterSeconds;
    }
    return problem;
  }

  /** Decides the error type (and an optional detail) for any thrown value. */
  private classify(exception: unknown): Classification {
    if (exception instanceof DomainException) {
      return { type: exception.errorType, detail: exception.detail };
    }
    if (exception instanceof HttpException) {
      return { type: this.typeForStatus(exception.getStatus()) };
    }
    const middlewareStatus = this.middlewareErrorStatus(exception);
    if (middlewareStatus !== undefined) {
      return { type: this.typeForStatus(middlewareStatus) };
    }
    if (this.databaseErrors.isUniqueViolation(exception)) {
      return { type: ErrorType.CONFLICT };
    }
    if (this.databaseErrors.isConnectionError(exception)) {
      return { type: ErrorType.SERVICE_UNAVAILABLE };
    }
    return { type: ErrorType.INTERNAL_ERROR };
  }

  /** Picks the nearest catalog type for an HTTP status without an exact match. */
  private typeForStatus(status: number): ErrorType {
    return (
      ProblemDetailsMapper.STATUS_TO_ERROR_TYPE.get(status) ??
      (status >= 500 ? ErrorType.INTERNAL_ERROR : ErrorType.VALIDATION_ERROR)
    );
  }

  /**
   * Reads the client error status of an error raised by Express middleware or its
   * router (the `http-errors` shape): a numeric 4xx `status` plus either a string
   * `type` (body parser, for example `entity.too.large`) or `expose: true` (for
   * example "Failed to decode param"). Other errors that happen to have a `status`
   * property are not trusted.
   */
  private middlewareErrorStatus(exception: unknown): number | undefined {
    if (
      exception instanceof Error &&
      'status' in exception &&
      typeof exception.status === 'number' &&
      exception.status >= 400 &&
      exception.status < 500 &&
      (('type' in exception && typeof exception.type === 'string') ||
        ('expose' in exception && exception.expose === true))
    ) {
      return exception.status;
    }
    return undefined;
  }
}
