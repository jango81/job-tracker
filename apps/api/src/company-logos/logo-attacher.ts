import { Inject, Injectable, Logger } from '@nestjs/common';
import { DeadlineRunner } from '@/common/cancellation/deadline-runner.js';
import { LOGO_ATTACH } from './company-logos.constants.js';
import { LogoAttachFailureReason } from './enums/logo-attach-failure-reason.enum.js';
import type { LogoAttachFailure } from './interfaces/logo-attach-failure.interface.js';
import { LogoAttachTimeoutError } from './logo-attach-timeout.error.js';
import { LogoDraftStore } from './logo-draft.store.js';
import { LogoStorageError } from './logo-storage.error.js';
import { LogoStorage } from './logo-storage.js';

/**
 * Saves the logo that waits in a draft and returns its key, for an application that is being
 * created. The Redis read and the upload share one time limit. The draft is not deleted, so a
 * retried save can attach it again.
 *
 * It never rejects: a logo that cannot be attached must not fail the save. Every null answer
 * except "storage is off" logs one warning with the user id and the reason, never the image,
 * the address or the credentials.
 */
@Injectable()
export class LogoAttacher {
  private readonly logger = new Logger(LogoAttacher.name);

  /**
   * @param drafts - Reads the waiting logo of the user.
   * @param storage - Stores the logo; off when no S3 credentials are set.
   * @param deadline - Runs the Redis read and the upload under the time limit.
   */
  constructor(
    @Inject(LogoDraftStore)
    private readonly drafts: Pick<LogoDraftStore, 'find'>,
    @Inject(LogoStorage)
    private readonly storage: Pick<LogoStorage, 'isConfigured' | 'save'>,
    private readonly deadline: DeadlineRunner,
  ) {}

  /**
   * Uploads the draft of the user and returns the key of its stored file.
   *
   * @param userId - Owner of the draft; the draft is looked up under this id only.
   * @param draftId - Id returned by the vacancy extraction.
   * @returns The key of the stored logo, or `null` when the logo is not attached: the storage
   * is off, the draft is unknown, expired or of another user, the Redis read or the upload
   * failed, or the time limit passed.
   */
  async attach(userId: string, draftId: string): Promise<string | null> {
    if (!this.storage.isConfigured) {
      return null;
    }
    try {
      const key = await this.deadline.run(
        new AbortController().signal,
        LOGO_ATTACH.timeoutMilliseconds,
        () => new LogoAttachTimeoutError(),
        (signal) => this.findAndSave(userId, draftId, signal),
      );
      if (key === null) {
        this.warnNotAttached(userId, {
          reason: LogoAttachFailureReason.DRAFT_NOT_FOUND,
        });
      }
      return key;
    } catch (error) {
      this.warnNotAttached(userId, this.failureOf(error));
      return null;
    }
  }

  /**
   * Reads the draft and uploads it.
   *
   * @param userId - Owner of the draft.
   * @param draftId - Id of the draft.
   * @param signal - Cancels the upload when the time limit passes.
   * @returns The key, or `null` when the draft is not found.
   */
  private async findAndSave(
    userId: string,
    draftId: string,
    signal: AbortSignal,
  ): Promise<string | null> {
    const image = await this.drafts.find(userId, draftId);
    if (image === null) {
      return null;
    }
    return this.storage.save(image, signal);
  }

  /**
   * Maps a failure to the fields of the warning. Only the storage reason, status and code are
   * kept; the message and the causes of the error are dropped.
   *
   * @param error - What the deadline or the storage threw.
   * @returns The failure to log.
   */
  private failureOf(error: unknown): LogoAttachFailure {
    if (error instanceof LogoStorageError) {
      return {
        reason: error.reason,
        status: error.status,
        code: error.code,
      };
    }
    if (error instanceof LogoAttachTimeoutError) {
      return { reason: LogoAttachFailureReason.TIMEOUT };
    }
    return { reason: LogoAttachFailureReason.ATTACH_FAILED };
  }

  /**
   * @param userId - Owner of the draft.
   * @param failure - Why the logo was not attached.
   */
  private warnNotAttached(userId: string, failure: LogoAttachFailure): void {
    this.logger.warn({ msg: 'logo not attached', userId, ...failure });
  }
}
