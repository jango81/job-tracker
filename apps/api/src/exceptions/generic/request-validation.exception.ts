import { DomainException } from '../domain.exception.js';
import { ErrorType } from '../enums/error-type.enum.js';
import type { FieldProblem } from '../interfaces/field-problem.interface.js';

/** Request validation failed; carries every invalid field. */
export class RequestValidationException extends DomainException {
  readonly errorType = ErrorType.VALIDATION_ERROR;

  /**
   * @param errors - All invalid fields of the request.
   */
  constructor(readonly errors: FieldProblem[]) {
    super('One or more fields are invalid.');
  }
}
