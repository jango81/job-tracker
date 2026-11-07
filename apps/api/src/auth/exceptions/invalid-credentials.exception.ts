import { DomainException } from '@/exceptions/domain.exception.js';
import { ErrorType } from '@/exceptions/enums/error-type.enum.js';

/**
 * Login failed. The same exception and detail are used for an unknown email and a
 * wrong password, so the response never reveals whether an account exists.
 */
export class InvalidCredentialsException extends DomainException {
  readonly errorType = ErrorType.UNAUTHENTICATED;

  constructor() {
    super('Invalid email or password.');
  }
}
