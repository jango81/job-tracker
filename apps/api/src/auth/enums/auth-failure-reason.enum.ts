/** Why an authentication attempt failed; logged as a field, never sent to the client. */
export enum AuthFailureReason {
  UNKNOWN_EMAIL = 'unknown-email',
  WRONG_PASSWORD = 'wrong-password',
  MISSING_REFRESH_TOKEN = 'missing-refresh-token',
  UNKNOWN_REFRESH_TOKEN = 'unknown-refresh-token',
  SESSION_EXPIRED = 'session-expired',
  ROTATION_CONFLICT = 'rotation-conflict',
}
