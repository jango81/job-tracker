import { DomainException } from '@/exceptions/domain.exception.js';
import { ErrorType } from '@/exceptions/enums/error-type.enum.js';

/**
 * The refresh token is missing, unknown, already rotated, or its session expired.
 * Clients get one generic `unauthenticated` problem and must log in again.
 */
export class InvalidRefreshTokenException extends DomainException {
  readonly errorType = ErrorType.UNAUTHENTICATED;
}
