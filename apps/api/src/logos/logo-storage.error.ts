import type { LogoStorageErrorReason } from './enums/logo-storage-error-reason.enum.js';

/**
 * A failed upload. It carries only safe fields and deliberately has no `cause`: SDK errors can
 * hold request and credential details, and the log serializer writes causes.
 */
export class LogoStorageError extends Error {
  /**
   * @param reason - Why the upload failed.
   * @param status - HTTP status of an `http-status` failure.
   * @param code - Network error code of a `request-failed` failure, for example `ECONNREFUSED`.
   */
  constructor(
    readonly reason: LogoStorageErrorReason,
    readonly status?: number,
    readonly code?: string,
  ) {
    super(
      `logo storage failed: ${reason}` +
        (status === undefined ? '' : `, status ${status}`) +
        (code === undefined ? '' : `, code ${code}`),
    );
    this.name = 'LogoStorageError';
  }
}
