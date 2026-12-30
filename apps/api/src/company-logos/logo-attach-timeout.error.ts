/**
 * The time limit of `LogoAttacher.attach` passed. It is the abort reason of the deadline and
 * never leaves the attacher: `attach` turns it into `null`.
 */
export class LogoAttachTimeoutError extends Error {
  constructor() {
    super('Logo attach timed out');
    this.name = 'LogoAttachTimeoutError';
  }
}
