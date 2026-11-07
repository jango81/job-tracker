import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';
import { ProblemDetailsFilter } from '@/exceptions/problem-details.filter.js';

/**
 * Keeps the Terminus report as the body of the health endpoint's 503, because probes
 * and monitoring read it. Handles nothing else: any other HTTP exception is delegated
 * to the global problem-details filter, so it still becomes `application/problem+json`.
 */
@Catch(HttpException)
export class HealthReportFilter implements ExceptionFilter<HttpException> {
  /** Status of a failed health check, as a plain number to compare with `getStatus()`. */
  private static readonly SERVICE_UNAVAILABLE: number =
    HttpStatus.SERVICE_UNAVAILABLE;

  /** Members of a Terminus report that are copied to the response. */
  private static readonly REPORT_KEYS = [
    'status',
    'info',
    'error',
    'details',
  ] as const;

  private readonly logger = new Logger(HealthReportFilter.name);

  constructor(private readonly problemFilter: ProblemDetailsFilter) {}

  /**
   * Writes the failed report as-is, or delegates to the problem-details filter.
   *
   * @param exception - The HTTP exception thrown while handling the health request.
   * @param host - Execution context of the failed request.
   */
  catch(exception: HttpException, host: ArgumentsHost): void {
    const report =
      exception.getStatus() === HealthReportFilter.SERVICE_UNAVAILABLE
        ? this.toFailedReport(exception.getResponse())
        : undefined;
    if (report === undefined) {
      this.problemFilter.catch(exception, host);
      return;
    }

    // Only the status is logged: the report may name hosts or other internals.
    this.logger.debug(`health check failed with ${exception.getStatus()}`);
    const response = host.switchToHttp().getResponse<Response>();
    if (response.headersSent) {
      return;
    }
    response.status(exception.getStatus()).json(report);
  }

  /**
   * Returns the whitelisted members of a failed Terminus report, or `undefined` when
   * the body is anything else.
   */
  private toFailedReport(body: unknown): Record<string, unknown> | undefined {
    if (
      typeof body !== 'object' ||
      body === null ||
      !('status' in body) ||
      body.status !== 'error' ||
      !('error' in body) ||
      typeof body.error !== 'object' ||
      body.error === null
    ) {
      return undefined;
    }
    const source: Record<string, unknown> = { ...body };
    return Object.fromEntries(
      HealthReportFilter.REPORT_KEYS.filter((key) => key in source).map(
        (key) => [key, source[key]],
      ),
    );
  }
}
