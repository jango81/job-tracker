import { DomainException } from '../../exceptions/domain.exception.js';
import { ErrorType } from '../../exceptions/enums/error-type.enum.js';

/**
 * The page behind the link could not be read. The detail never says why (dead link,
 * refusal, internal address), so every such link gets the same answer.
 */
export class VacancyPageUnavailableException extends DomainException {
  readonly errorType = ErrorType.VACANCY_PAGE_UNAVAILABLE;

  constructor() {
    super('The vacancy page could not be read.');
  }
}
