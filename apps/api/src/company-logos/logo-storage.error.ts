import type { LogoStorageErrorReason } from './enums/logo-storage-error-reason.enum.js';

/**
 * A failed logo upload. It is not a `DomainException`: the caller decides what happens to the
 * application. The message is built only from the reason, status and code, so the credentials,
 * the URL, the request and the response body never reach it.
 *
 * It deliberately has no `cause`. SDK errors carry request details, and the log serializer
 * writes causes.
 */
export class LogoStorageError extends Error {
  /** Why the upload failed. */
  readonly reason: LogoStorageErrorReason;

  /** HTTP status of an `http-status` failure. */
  readonly status: number | undefined;

  /** Machine error code of a `network` failure, for example `ECONNREFUSED`. */
  readonly code: string | undefined;

  /**
   * @param reason - Why the upload failed.
   * @param details - Status and code, when the reason has them.
   */
  constructor(
    reason: LogoStorageErrorReason,
    details: { readonly status?: number; readonly code?: string } = {},
  ) {
    super(
      `Logo storage failed: ${reason}` +
        (details.status === undefined ? '' : `, status ${details.status}`) +
        (details.code === undefined ? '' : `, code ${details.code}`),
    );
    this.name = 'LogoStorageError';
    this.reason = reason;
    this.status = details.status;
    this.code = details.code;
  }
}
