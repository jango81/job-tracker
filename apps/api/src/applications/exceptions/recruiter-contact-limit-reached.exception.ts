import { DomainException } from '@/exceptions/domain.exception.js';
import { ErrorType } from '@/exceptions/enums/error-type.enum.js';
import { RECRUITER_CONTACT_LIMITS } from '../applications.constants.js';

/** The application already has the maximum number of contacts, so no contact is added. */
export class RecruiterContactLimitReachedException extends DomainException {
  readonly errorType = ErrorType.CONFLICT;

  constructor() {
    super(
      `An application can have at most ${RECRUITER_CONTACT_LIMITS.maxPerApplication} contacts.`,
    );
  }
}
