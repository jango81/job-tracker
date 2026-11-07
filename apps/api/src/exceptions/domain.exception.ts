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
   * @param options - Standard error options; `cause` keeps the original error for the
   * server log (it is never sent to the client).
   */
  constructor(
    readonly detail?: string,
    options?: ErrorOptions,
  ) {
    super(detail ?? new.target.name, options);
    this.name = new.target.name;
  }
}
