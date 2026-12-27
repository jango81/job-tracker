/** The API did not answer a live poll within `WAIT_LIMIT_MS`. The caller must not send its request. */
export class ServerWaitTimeoutError extends Error {
  constructor() {
    super('The API did not wake up in time.');
    this.name = 'ServerWaitTimeoutError';
  }
}
