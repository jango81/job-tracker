/** Claims the API puts into an access token (besides the standard `iat` and `exp`). */
export interface AccessTokenPayload {
  /** User id. */
  readonly sub: string;
  /** Session id; logout deletes this session. */
  readonly sid: string;
}
