/** Details of the client that opens a session; stored with the session, never logged. */
export interface ClientInfo {
  /** `User-Agent` header, if sent. */
  readonly userAgent?: string;
  /** Client IP address, if known. */
  readonly ip?: string;
}
