import { Injectable } from '@nestjs/common';
import { ExtractionTimeoutError } from './exceptions/extraction-timeout.error.js';
import { VACANCY_EXTRACTION_LIMITS } from './vacancy-extraction.constants.js';

/**
 * Runs one extraction under the total time limit, queue and retry included. The operation
 * gets a signal that is aborted by the caller or by the time limit, whichever comes first,
 * so page reads and model calls stop. The result never waits for an operation that ignores
 * its signal.
 */
@Injectable()
export class ExtractionDeadline {
  /**
   * @param callerSignal - Signal of the client's request.
   * @param operation - The work; it must pass the signal on to every call it makes.
   * @returns The value of the operation.
   * @throws ExtractionTimeoutError when the time limit passed first.
   * @throws The caller's abort reason, unchanged, when the caller aborts first.
   */
  async run<T>(
    callerSignal: AbortSignal,
    operation: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    callerSignal.throwIfAborted();
    const controller = new AbortController();
    const { signal } = controller;
    const onCallerAbort = (): void => controller.abort(callerSignal.reason);
    const timer = setTimeout(
      () => controller.abort(new ExtractionTimeoutError()),
      VACANCY_EXTRACTION_LIMITS.totalTimeoutMs,
    );
    callerSignal.addEventListener('abort', onCallerAbort, { once: true });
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
