/**
 * The client closed the connection before the response was sent. It is the abort reason of
 * the signal that a handler works with, so it reaches the exception filter unchanged. The
 * filter writes nothing and logs nothing for it. The message is fixed and holds no user data.
 */
export class ClientDisconnectedError extends Error {
  override readonly name = 'ClientDisconnectedError';

  constructor() {
    super('client disconnected');
  }
}
