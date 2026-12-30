/**
 * Why a waiting logo was not attached on save. Storage failures keep their own reasons
 * (`LogoStorageErrorReason`). Callers branch on these values; none carries the error text.
 */
export enum LogoAttachFailureReason {
  /** The draft is unknown, expired or belongs to another user. */
  DRAFT_NOT_FOUND = 'draft-not-found',

  /** The Redis read and the upload together passed the time limit. */
  TIMEOUT = 'timeout',

  /** Any other failure, such as a Redis error. The text is not kept, so nothing can leak. */
  ATTACH_FAILED = 'attach-failed',
}
