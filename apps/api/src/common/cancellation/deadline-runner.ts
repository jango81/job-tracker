import { Injectable } from '@nestjs/common';

/**
 * Runs one operation under a time limit. The operation gets a signal that is aborted by the
 * caller or by the time limit, whichever comes first, so the work stops. The result never
 * waits for an operation that ignores its signal. Each call brings its own limit and its own
 * timeout error, so one runner serves every module.
 */
@Injectable()
export class DeadlineRunner {
  /**
   * @param callerSignal - Signal of the caller.
   * @param ms - Time limit in milliseconds.
   * @param createTimeoutError - Creates the abort reason. It is called only when the time limit
   * passes first.
   * @param operation - The work; it must pass the signal on to every call it makes.
   * @returns The value of the operation.
   * @throws The error made by `createTimeoutError` when the time limit passes first.
   * @throws The caller's abort reason, unchanged, when the caller aborts first.
   */
  async run<T>(
    callerSignal: AbortSignal,
    ms: number,
    createTimeoutError: () => Error,
    operation: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    callerSignal.throwIfAborted();
    const controller = new AbortController();
    const { signal } = controller;
    const onCallerAbort = (): void => controller.abort(callerSignal.reason);
    const timer = setTimeout(() => controller.abort(createTimeoutError()), ms);
    callerSignal.addEventListener('abort', onCallerAbort);
    const aborted = new Promise<never>((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), {
        once: true,
      });
    });
    try {
      return await Promise.race([operation(signal), aborted]);
    } finally {
      clearTimeout(timer);
      callerSignal.removeEventListener('abort', onCallerAbort);
    }
  }
}
