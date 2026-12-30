/** Why a logo could not be stored. */
export enum LogoStorageErrorReason {
  NOT_CONFIGURED = 'not-configured',
  /** The storage answered with an error status. */
  HTTP_STATUS = 'http-status',
  /** No usable answer arrived. */
  REQUEST_FAILED = 'request-failed',
}
