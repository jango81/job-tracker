import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { REDIS_CLIENT } from '@/common/constants.js';
import { LOGO_DRAFT } from './company-logos.constants.js';

/** The Redis commands the store uses. */
export type LogoDraftRedis = Pick<Redis, 'set' | 'getBuffer'>;

/**
 * Keeps the WebP logo of a vacancy draft in Redis until the application is saved.
 *
 * A draft is stored under the id of the user who asked for it, so the user id in the key
 * is the ownership check: a draft id of another user is looked up under the caller's own
 * id and is never found. A draft expires after `LOGO_DRAFT.lifetimeSeconds`. Finding a
 * draft does not delete it, so a retried save can use it again. Redis errors are not caught
 * here; the caller decides what they mean.
 */
@Injectable()
export class LogoDraftStore {
  /** @param redis - The shared Redis client. */
  constructor(
    @Inject(REDIS_CLIENT)
    private readonly redis: LogoDraftRedis,
  ) {}

  /**
   * Stores the bytes of a logo as a new draft of the user.
   *
   * @param userId - Owner of the draft.
   * @param image - WebP bytes, stored unchanged.
   * @returns The id of the new draft.
   */
  async stage(userId: string, image: Buffer): Promise<string> {
    const draftId = randomUUID();
    await this.redis.set(
      this.keyOf(userId, draftId),
      image,
      'EX',
      LOGO_DRAFT.lifetimeSeconds,
    );
    return draftId;
  }

  /**
   * Reads the bytes of a draft of the user.
   *
   * @param userId - Owner the draft must belong to; it is part of the key.
   * @param draftId - Id returned by `stage`.
   * @returns The stored bytes, or `null` when the draft is unknown, expired or of another user.
   */
  async find(userId: string, draftId: string): Promise<Buffer | null> {
    return this.redis.getBuffer(this.keyOf(userId, draftId));
  }

  /**
   * @param userId - Owner of the draft.
   * @param draftId - Id of the draft.
   * @returns The Redis key of the draft.
   */
  private keyOf(userId: string, draftId: string): string {
    return `${LOGO_DRAFT.keyPrefix}:${userId}:${draftId}`;
  }
}
