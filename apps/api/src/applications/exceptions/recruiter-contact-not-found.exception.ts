import { DomainException } from '@/exceptions/domain.exception.js';
import { ErrorType } from '@/exceptions/enums/error-type.enum.js';

/**
 * The contact does not exist or does not belong to the application in the path. Both
 * cases use the same exception and detail, so the response never reveals whether a
 * contact exists under another application.
 */
export class RecruiterContactNotFoundException extends DomainException {
  readonly errorType = ErrorType.RESOURCE_NOT_FOUND;

  constructor() {
    super('No contact with the given id exists.');
  }
}
