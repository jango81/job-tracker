/**
 * The time limit of the logo step passed. It is the abort reason of the step's signal. The
 * message is fixed and holds no user data.
 */
export class LogoTimeoutError extends Error {
  override readonly name = 'LogoTimeoutError';

  constructor() {
    super('logo step timed out');
  }
}
