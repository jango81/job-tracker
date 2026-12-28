/**
 * The total time limit of one extraction passed. It is the abort reason of the operation's
 * signal, so the work stops and the caller can tell it from a client disconnect. The message
 * is fixed and holds no user data.
 */
export class ExtractionTimeoutError extends Error {
  override readonly name = 'ExtractionTimeoutError';

  constructor() {
    super('vacancy extraction timed out');
  }
}
