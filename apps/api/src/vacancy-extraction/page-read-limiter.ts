import { Injectable } from '@nestjs/common';
import { ExtractionBusyException } from './exceptions/extraction-busy.exception.js';
import { VACANCY_EXTRACTION_LIMITS } from './vacancy-extraction.constants.js';

/** A request waiting for a slot; `grant` lets it run. */
interface PageReadWaiter {
  readonly grant: () => void;
}

/**
 * Limits how many vacancy pages are read (and parsed) at the same time in this process,
 * because parsing a hostile page can block the event loop for a moment. Waiting requests
 * leave the queue when their signal aborts; a full queue refuses at once. A slot is always
 * released, also when the task fails. Logo downloads use the same slots. The model call is not
 * limited here.
 */
@Injectable()
export class PageReadLimiter {
  private active = 0;
  private readonly queue: PageReadWaiter[] = [];

  /**
   * @param signal - Signal of the request; a waiting request gives up when it aborts.
   * @param task - The page read; it gets the same signal.
   * @returns The value of the task.
   * @throws ExtractionBusyException when the queue is full.
   * @throws The abort reason of `signal`, unchanged, when it aborts while waiting or running.
   */
  async run<T>(
    signal: AbortSignal,
    task: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    await this.acquire(signal);
    try {
      signal.throwIfAborted();
      return await task(signal);
    } finally {
      this.release();
    }
  }

  /** Takes a free slot, or waits in the queue for one. */
  private async acquire(signal: AbortSignal): Promise<void> {
    signal.throwIfAborted();
    if (this.active < VACANCY_EXTRACTION_LIMITS.pageReadConcurrency) {
      this.active += 1;
      return;
    }
    if (this.queue.length >= VACANCY_EXTRACTION_LIMITS.pageReadQueueLength) {
      throw new ExtractionBusyException();
    }
    await new Promise<void>((resolve, reject) => {
      const onAbort = (): void => {
        this.removeWaiter(waiter);
        reject(signal.reason);
      };
      const waiter: PageReadWaiter = {
        grant: () => {
          signal.removeEventListener('abort', onAbort);
          resolve();
        },
      };
      this.queue.push(waiter);
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  /** Hands the slot to the next waiter, or frees it when nobody waits. */
  private release(): void {
    const next = this.queue.shift();
    if (next === undefined) {
      this.active -= 1;
      return;
    }
    next.grant();
  }

  /** Removes a waiter that gave up, so it never takes a slot later. */
  private removeWaiter(waiter: PageReadWaiter): void {
    const index = this.queue.indexOf(waiter);
    if (index !== -1) {
      this.queue.splice(index, 1);
    }
  }
}
