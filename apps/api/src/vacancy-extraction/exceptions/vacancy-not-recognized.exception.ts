import { DomainException } from '../../exceptions/domain.exception.js';
import { ErrorType } from '../../exceptions/enums/error-type.enum.js';

/** The page was read, but it does not hold a single vacancy with a company or a role. */
export class VacancyNotRecognizedException extends DomainException {
  readonly errorType = ErrorType.VACANCY_NOT_RECOGNIZED;

  constructor() {
    super('No single vacancy was found on the page.');
  }
}
