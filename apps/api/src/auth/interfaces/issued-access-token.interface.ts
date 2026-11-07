/** A freshly signed access token and its lifetime. */
export interface IssuedAccessToken {
  /** The signed JWT (HS256). */
  readonly accessToken: string;
  /** Lifetime in seconds from now; equals `exp - iat` of the token. */
  readonly expiresIn: number;
}
