import { Injectable } from '@nestjs/common';

/** Limits how long the caller waits for an asynchronous operation. */
@Injectable()
export class TimeoutRunner {
  /** Message of the error thrown when the time limit is reached. */
  static readonly TIMEOUT_MESSAGE = 'operation timed out';

  /**
   * Resolves or rejects like `operation`, but rejects once `ms` milliseconds pass first.
   * The timer is always cleared, so it never keeps the process alive.
   *
   * @param operation - The operation to wait for.
   * @param ms - Time limit in milliseconds.
   * @returns The value of `operation` if it settles in time.
   * @throws Error `operation timed out` when the limit is reached.
   */
  async run<T>(operation: Promise<T>, ms: number): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(TimeoutRunner.TIMEOUT_MESSAGE)),
        ms,
      );
    });
    try {
      return await Promise.race([operation, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }
}
