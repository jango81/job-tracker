import type { ErrorType } from './enums/error-type.enum.js';

/**
 * Base class of every error that services throw on purpose. Services throw only
 * subclasses of this class and never Nest `HttpException`s, so business code stays
 * independent of HTTP. The exception filter turns `errorType` into a problem document.
 */
export abstract class DomainException extends Error {
  /** Catalog entry that decides the HTTP status, title and `type` URI. */
  abstract readonly errorType: ErrorType;

  /**
   * @param detail - Explanation of this occurrence. It is sent to the client, so it
   * must be safe to show: no internals and no data of other users.
   */
  constructor(readonly detail?: string) {
    super(detail ?? new.target.name);
    this.name = new.target.name;
  }
}
