import { DomainException } from '../../exceptions/domain.exception.js';
import { ErrorType } from '../../exceptions/enums/error-type.enum.js';

/** Too many vacancy pages are waiting to be read; the request is refused at once. */
export class ExtractionBusyException extends DomainException {
  readonly errorType = ErrorType.SERVICE_UNAVAILABLE;

  constructor() {
    super('Too many vacancy pages are being read. Try again shortly.');
  }
}
