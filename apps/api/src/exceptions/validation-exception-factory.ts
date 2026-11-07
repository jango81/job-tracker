import { Injectable } from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import { RequestValidationException } from './generic/request-validation.exception.js';
import type { FieldProblem } from './interfaces/field-problem.interface.js';

/**
 * Builds the exception for the global `ValidationPipe` (`exceptionFactory`). It lists
 * all invalid fields with JSON Pointers (nested fields and array items included). Only
 * the default constraint messages are used, which name the field but never contain the
 * rejected value.
 */
@Injectable()
export class ValidationExceptionFactory {
  /** Maximum number of reported field problems, so a hostile body cannot bloat the response. */
  private static readonly MAX_FIELD_PROBLEMS = 50;

  /** Maximum length of a pointer or detail text in a validation error. */
  private static readonly MAX_TEXT_LENGTH = 200;

  /** Fixed text for unknown properties, so the default message is not echoed. */
  private static readonly UNKNOWN_FIELD_DETAIL = 'Unknown field.';

  /** class-validator constraint key for a property that is not in the DTO whitelist. */
  private static readonly WHITELIST_CONSTRAINT = 'whitelistValidation';

  /**
   * Converts class-validator errors into a `RequestValidationException`.
   *
   * @param errors - Validation errors reported by class-validator.
   * @returns The exception to throw.
   */
  create(errors: ValidationError[]): RequestValidationException {
    return new RequestValidationException(
      this.collectProblems(errors, '#').slice(
        0,
        ValidationExceptionFactory.MAX_FIELD_PROBLEMS,
      ),
    );
  }

  /** Collects the constraint messages of the errors and of their nested children. */
  private collectProblems(
    errors: ValidationError[],
    parentPath: string,
  ): FieldProblem[] {
    return errors.flatMap((error) => {
      const path = `${parentPath}/${this.escapeSegment(error.property)}`;
      const own = Object.entries(error.constraints ?? {}).map(
        ([constraint, message]) => ({
          pointer: this.truncatePointer(path),
          detail:
            constraint === ValidationExceptionFactory.WHITELIST_CONSTRAINT
              ? ValidationExceptionFactory.UNKNOWN_FIELD_DETAIL
              : this.truncate(message),
        }),
      );
      return [...own, ...this.collectProblems(error.children ?? [], path)];
    });
  }

  /**
   * Escapes one JSON Pointer segment (RFC 6901: `~` becomes `~0`, `/` becomes `~1`),
   * then percent-encodes it for the URI fragment form.
   */
  private escapeSegment(segment: string): string {
    return encodeURIComponent(
      segment.replaceAll('~', '~0').replaceAll('/', '~1'),
    );
  }

  /**
   * Cuts a pointer to `ValidationExceptionFactory.MAX_TEXT_LENGTH` characters without leaving a partial `%XX`
   * escape or a partial multi-byte character at the end.
   */
  private truncatePointer(pointer: string): string {
    let cut = pointer.slice(0, ValidationExceptionFactory.MAX_TEXT_LENGTH);
    while (cut.length > 0) {
      try {
        decodeURIComponent(cut);
        return cut;
      } catch {
        cut = cut.slice(0, -1);
      }
    }
    return cut;
  }

  /** Cuts a text to `ValidationExceptionFactory.MAX_TEXT_LENGTH` characters. */
  private truncate(text: string): string {
    return text.slice(0, ValidationExceptionFactory.MAX_TEXT_LENGTH);
  }
}
