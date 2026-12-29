/** Why a logo could not be stored. Callers branch on it; no reason carries request details. */
export enum LogoStorageErrorReason {
  /** The S3 settings are not all set. Nothing was sent. */
  NOT_CONFIGURED = 'not-configured',

  /** The storage answered with a non-2xx status, such as a wrong secret or bucket. */
  HTTP_STATUS = 'http-status',

  /** The connection failed or was refused. The machine code says which. */
  NETWORK = 'network',

  /** Any other failure, with no details, so nothing from the request can leak. */
  UNEXPECTED = 'unexpected',
}
