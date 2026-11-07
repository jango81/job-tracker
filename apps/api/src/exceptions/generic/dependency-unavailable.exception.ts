import { DomainException } from '../domain.exception.js';
import { ErrorType } from '../enums/error-type.enum.js';

/**
 * A required dependency (for example Redis) failed, so the request cannot be handled
 * safely. Pass the original error as `cause`: it is logged by the exception filter and
 * never sent to the client.
 */
export class DependencyUnavailableException extends DomainException {
  readonly errorType = ErrorType.SERVICE_UNAVAILABLE;
}
