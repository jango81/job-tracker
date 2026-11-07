/** The caller of a protected route, taken from a verified access token. */
export interface AuthenticatedUser {
  /** User id (`sub` claim). */
  readonly userId: string;
  /** Session id (`sid` claim). */
  readonly sessionId: string;
}
