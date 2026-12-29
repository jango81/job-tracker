import { Injectable } from '@nestjs/common';
import { ExtractionAlreadyRunningException } from './exceptions/extraction-already-running.exception.js';

/**
 * Lets one user run one vacancy extraction at a time, in this process. A second extraction of
 * the same user is refused at once, so one account behind many addresses cannot take all the
 * page-read slots. Other users are not affected. The slot is taken and freed in memory only.
 */
@Injectable()
export class UserExtractionSlots {
  private readonly busyUsers = new Set<string>();

  /**
   * Runs the task while it holds the user's slot. The check and the claim happen before the
   * first `await`, so two calls in the same tick cannot both pass. The slot is freed when the
   * task settles, whether it succeeds or fails.
   *
   * @param userId - The user who wants to run an extraction.
   * @param task - The work to run under the slot.
   * @returns The value of the task.
   * @throws ExtractionAlreadyRunningException when the user already has an extraction running
   * or queued; the task is not called then.
   * @throws The error of the task, unchanged, when it fails.
   */
  async run<T>(userId: string, task: () => Promise<T>): Promise<T> {
    if (this.busyUsers.has(userId)) {
      throw new ExtractionAlreadyRunningException();
    }
    this.busyUsers.add(userId);
    try {
      return await task();
    } finally {
      this.busyUsers.delete(userId);
    }
  }
}
