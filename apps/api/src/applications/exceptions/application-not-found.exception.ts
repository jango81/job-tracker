import { DomainException } from '@/exceptions/domain.exception.js';
import { ErrorType } from '@/exceptions/enums/error-type.enum.js';

/**
 * The application does not exist or belongs to another user. Both cases use the same
 * exception and detail, so the response never reveals whether an application exists.
 */
export class ApplicationNotFoundException extends DomainException {
  readonly errorType = ErrorType.APPLICATION_NOT_FOUND;

  constructor() {
    super('No application with the given id exists.');
  }
}
