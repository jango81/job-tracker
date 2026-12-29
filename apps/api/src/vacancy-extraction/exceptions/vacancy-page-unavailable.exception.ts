import { DomainException } from '@/exceptions/domain.exception.js';
import { ErrorType } from '@/exceptions/enums/error-type.enum.js';

/**
 * The page behind the link could not be read. The detail never says why (dead link,
 * refusal, internal address), so every such link gets the same answer: a different answer
 * for an internal address and for a dead link would let a user scan the internal network.
 * The reason is only in the log of the page reader.
 */
export class VacancyPageUnavailableException extends DomainException {
  readonly errorType = ErrorType.VACANCY_PAGE_UNAVAILABLE;

  constructor() {
    super('The vacancy page could not be read.');
  }
}
