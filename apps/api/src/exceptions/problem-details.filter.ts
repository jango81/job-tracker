import {
  Catch,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { ProblemDetails } from './interfaces/problem-details.interface.js';
import { PROBLEM_CONTENT_TYPE } from './exceptions.constants.js';
import { ClientDisconnectedError } from '../common/cancellation/client-disconnected.error.js';
import { ProblemDetailsMapper } from './problem-details.mapper.js';

/**
 * Global exception filter: turns every thrown value into an RFC 9457 problem document
 * (see `apps/api/docs/errors.md`). Server failures are logged here, once, as structured
 * fields plus the error object. What of the error reaches the log is decided by the
 * `ErrorLogSerializer` of the logger, not here. The response never contains the error.
 * Client errors (4xx) are routine and are not logged as errors. A `rate-limited`
 * problem also gets the `Retry-After` header with its `retryAfterSeconds`.
 */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  /** Response header that tells a throttled client how long to wait (RFC 9110). */
  private static readonly RETRY_AFTER_HEADER = 'Retry-After';

  /** First status code that counts as a server failure. */
  private static readonly SERVER_ERROR_STATUS = 500;

  private readonly logger = new Logger(ProblemDetailsFilter.name);

  constructor(private readonly mapper: ProblemDetailsMapper) {}

  /**
   * Builds the problem document and writes it to the response.
   *
   * @param exception - Anything thrown while handling the request.
   * @param host - Execution context of the failed request.
   */
  catch(exception: unknown, host: ArgumentsHost): void {
    // The client left, so there is nobody to answer and nothing to report.
    if (exception instanceof ClientDisconnectedError) {
      return;
    }
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();

    const problem = this.mapper.map(exception, request);

    if (problem.status >= ProblemDetailsFilter.SERVER_ERROR_STATUS) {
      this.logFailure(exception, problem);
    }

    if (response.headersSent) {
      return;
    }
    if (problem.retryAfterSeconds !== undefined) {
      response.setHeader(
        ProblemDetailsFilter.RETRY_AFTER_HEADER,
        String(problem.retryAfterSeconds),
      );
    }
    response.status(problem.status).type(PROBLEM_CONTENT_TYPE).json(problem);
  }

  /** Logs a server failure. A logging failure must never block the response. */
  private logFailure(exception: unknown, problem: ProblemDetails): void {
    try {
      this.logger.error({
        msg: 'request failed',
        err: exception,
        status: problem.status,
        errorType: problem.type,
        requestId: problem.requestId,
        instance: problem.instance,
      });
    } catch {
      // Intentionally ignored: the problem document is still sent.
    }
  }
}
