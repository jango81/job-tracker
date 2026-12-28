import { Injectable } from '@nestjs/common';
import type { UserExtractionSlot } from './interfaces/user-extraction-slot.interface.js';

/**
 * Lets one user run one vacancy extraction at a time, in this process. A second extraction of
 * the same user is refused at once, so one account behind many addresses cannot take all the
 * page-read slots. Other users are not affected. The slot is taken and freed in memory only.
 */
@Injectable()
export class UserExtractionSlots {
  private readonly busyUsers = new Set<string>();

  /**
   * Claims the user's slot.
   *
   * @param userId - The user who wants to run an extraction.
   * @returns The claim, or `null` when the user already has an extraction running or queued.
   */
  acquire(userId: string): UserExtractionSlot | null {
    if (this.busyUsers.has(userId)) {
      return null;
    }
    this.busyUsers.add(userId);
    let held = true;
    return {
      release: () => {
        if (held) {
          held = false;
          this.busyUsers.delete(userId);
        }
      },
    };
  }
}
