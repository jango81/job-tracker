import { DomainException } from '../../exceptions/domain.exception.js';
import { ErrorType } from '../../exceptions/enums/error-type.enum.js';

/** The application-wide daily limit of vacancy extraction is used up until midnight UTC. */
export class ExtractionUnavailableTodayException extends DomainException {
  readonly errorType = ErrorType.SERVICE_UNAVAILABLE;

  constructor() {
    super('Vacancy extraction is not available today.');
  }
}
