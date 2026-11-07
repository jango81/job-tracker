import { DomainException } from '@/exceptions/domain.exception.js';
import { ErrorType } from '@/exceptions/enums/error-type.enum.js';

/**
 * The access token is missing, malformed, expired, wrongly signed or carries invalid
 * claims, or its user no longer exists. Clients get one generic `unauthenticated`
 * problem that never says which check failed.
 */
export class InvalidAccessTokenException extends DomainException {
  readonly errorType = ErrorType.UNAUTHENTICATED;
}
