import { DomainException } from '../domain.exception.js';
import { ErrorType } from '../enums/error-type.enum.js';

/**
 * The request conflicts with the current state of a resource, for example a version
 * conflict or a duplicate value. Named so it does not clash with Nest's `ConflictException`.
 */
export class ResourceConflictException extends DomainException {
  readonly errorType = ErrorType.CONFLICT;
}
