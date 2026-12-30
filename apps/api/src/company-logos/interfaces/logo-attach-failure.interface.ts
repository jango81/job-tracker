import type { LogoAttachFailureReason } from '../enums/logo-attach-failure-reason.enum.js';
import type { LogoStorageErrorReason } from '../enums/logo-storage-error-reason.enum.js';

/** Why a waiting logo was not attached, as it is written to the warning log. */
export interface LogoAttachFailure {
  /** The attach reason, or the storage reason of a failed upload. */
  readonly reason: LogoAttachFailureReason | LogoStorageErrorReason;

  /** HTTP status of a storage `http-status` failure. */
  readonly status?: number;

  /** Machine code of a storage `network` failure, for example `ECONNREFUSED`. */
  readonly code?: string;
}
