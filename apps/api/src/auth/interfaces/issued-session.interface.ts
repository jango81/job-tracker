import type { IssuedAccessToken } from './issued-access-token.interface.js';

/**
 * Tokens of a session after registration, login or refresh. The access token goes into
 * the response body; the refresh token goes into the HttpOnly cookie.
 */
export interface IssuedSession extends IssuedAccessToken {
  /** The new refresh token in plain form; only its hash is stored. */
  readonly refreshToken: string;
  /** Absolute end of the session; the cookie's `Max-Age` is the time left until it. */
  readonly refreshTokenExpiresAt: Date;
}
