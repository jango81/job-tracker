import { DomainException } from '@/exceptions/domain.exception.js';
import { ErrorType } from '@/exceptions/enums/error-type.enum.js';

/**
 * Registration with an email that already has an account. The detail is generic and
 * never echoes the email. Answering 409 reveals that the email is taken; this
 * usability trade-off is limited by the strict rate limit on registration.
 */
export class EmailAlreadyRegisteredException extends DomainException {
  readonly errorType = ErrorType.CONFLICT;

  constructor() {
    super('The email address cannot be registered.');
  }
}
