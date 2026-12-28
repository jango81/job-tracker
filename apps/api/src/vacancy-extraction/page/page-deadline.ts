import { Inject, Injectable } from '@nestjs/common';
import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { PageLoadError } from './exceptions/page-load.error.js';
import type { PageLoaderOptions } from './interfaces/page-loader-options.interface.js';
import { PAGE_LOADER_OPTIONS } from './page.constants.js';

/** Limits the total time of a page read that consists of several requests. */
@Injectable()
export class PageDeadline {
  constructor(
    @Inject(PAGE_LOADER_OPTIONS)
    private readonly options: PageLoaderOptions,
  ) {}

  /**
   * Runs an operation under one time limit. The operation gets a signal that is aborted by
   * the caller or by the deadline, whichever comes first. The result never waits for an
   * operation that ignores the signal.
   *
   * @param callerSignal - Signal of the caller.
   * @param operation - Work to do; it must pass the signal on to every request.
   * @returns The value of the operation.
   * @throws PageLoadError with `PageFailureReason.TIMEOUT` when the time is up.
   * @throws The caller's abort reason, unchanged, when the caller aborts.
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
      () => controller.abort(new PageLoadError(PageFailureReason.TIMEOUT)),
      this.options.deadlineMs,
    );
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
