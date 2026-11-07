import { DomainException } from '../domain.exception.js';
import { ErrorType } from '../enums/error-type.enum.js';

/** An entity does not exist or does not belong to the caller (the two look identical). */
export class ResourceNotFoundException extends DomainException {
  readonly errorType = ErrorType.RESOURCE_NOT_FOUND;
}
