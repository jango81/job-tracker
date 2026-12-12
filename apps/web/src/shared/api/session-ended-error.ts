/**
 * The session ended while a token refresh was running, so the refresh's answer was discarded.
 * A request that waited on that refresh fails with this error and is not retried.
 */
export class SessionEndedError extends Error {
  constructor() {
    super('The session ended while the access token was being refreshed.');
    this.name = 'SessionEndedError';
  }
}
