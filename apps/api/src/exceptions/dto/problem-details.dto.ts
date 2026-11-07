import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { FieldProblem } from '../interfaces/field-problem.interface.js';
import type { ProblemDetails } from '../interfaces/problem-details.interface.js';

/** One invalid field of a request. */
export class FieldProblemDto implements FieldProblem {
  /** JSON Pointer (RFC 6901, fragment form) to the invalid field. */
  @ApiProperty({ example: '#/vacancyUrl' })
  pointer: string;

  /** What is wrong with the field. Never contains the rejected value. */
  @ApiProperty({ example: 'vacancyUrl must be a URL address' })
  detail: string;
}

/**
 * Error body of every failed request: an RFC 9457 problem document, sent with the
 * media type `application/problem+json`. Clients branch on `type`, never on `title`
 * or `detail`.
 */
export class ProblemDetailsDto implements ProblemDetails {
  /** Stable URI that identifies the error type. */
  @ApiProperty({
    example: 'https://job-tracker.example/errors/validation-error',
  })
  type: string;

  /** Short summary of the error type; the same for every occurrence. */
  @ApiProperty({ example: 'Request validation failed' })
  title: string;

  /** HTTP status code of the response. */
  @ApiProperty({ example: 400 })
  status: number;

  /** Explanation of this occurrence, safe to show to the user. */
  @ApiPropertyOptional({ example: 'One or more fields are invalid.' })
  detail?: string;

  /** Request path of this occurrence. */
  @ApiProperty({ example: '/api/v1/applications' })
  instance: string;

  /** Correlation id of the request; the same id is on its server log lines. */
  @ApiProperty({ example: 'b7a1c0de-5a3e-4d8a-8d0a-2f6b9a1c4e77' })
  requestId: string;

  /** Invalid fields; present for `validation-error` only. */
  @ApiPropertyOptional({ type: () => [FieldProblemDto] })
  errors?: FieldProblemDto[];

  /**
   * Whole seconds until the client may retry; present for `rate-limited` only.
   * Mirrors the `Retry-After` response header.
   */
  @ApiPropertyOptional({ type: 'integer', minimum: 1, example: 42 })
  retryAfterSeconds?: number;
}
