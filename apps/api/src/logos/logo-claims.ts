import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { REDIS_CLIENT } from '@/common/constants.js';
import { ErrorCodeReader } from '@/common/utils/error-code-reader.js';
import { TimeoutRunner } from '@/common/utils/timeout-runner.js';
import { LOGO_CLAIM } from './logos.constants.js';

/**
 * Remembers in Redis which logos a user's own autofill stored, so only those can be attached.
 * A Redis problem never reaches the caller: the logo then counts as not claimed.
 */
@Injectable()
export class LogoClaims {
  private readonly logger = new Logger(LogoClaims.name);

  constructor(
    @Inject(REDIS_CLIENT)
    private readonly redis: Pick<Redis, 'set' | 'exists'>,
    private readonly errorCodes: ErrorCodeReader,
    private readonly timeoutRunner: TimeoutRunner,
  ) {}

  /**
   * Claims a stored logo for the user for 24 hours.
   *
   * @param userId - The user whose autofill stored the logo.
   * @param key - Object key of the logo.
   * @returns `true` when the claim was written; `false` when Redis failed or timed out.
   */
  async add(userId: string, key: string): Promise<boolean> {
    return this.ask(userId, 'failed to add logo claim', async () => {
      const reply = await this.redis.set(
        this.claimKey(userId, key),
        '1',
        'EX',
        LOGO_CLAIM.TTL_SECONDS,
      );
      return reply === 'OK';
    });
  }

  /**
   * @param userId - The user who wants to attach the logo.
   * @param key - Object key of the logo.
   * @returns `true` when the user holds a claim; `false` otherwise, also when Redis failed or
   * timed out.
   */
  async has(userId: string, key: string): Promise<boolean> {
    return this.ask(userId, 'failed to check logo claim', async () => {
      return (await this.redis.exists(this.claimKey(userId, key))) === 1;
    });
  }

  private async ask(
    userId: string,
    failureMessage: string,
    command: () => Promise<boolean>,
  ): Promise<boolean> {
    try {
      return await this.timeoutRunner.run(command(), LOGO_CLAIM.WAIT_MS);
    } catch (error: unknown) {
      this.logger.warn({
        msg: failureMessage,
        userId,
        errorCode: this.errorCodes.read(error),
      });
      return false;
    }
  }

  private claimKey(userId: string, key: string): string {
    return `${LOGO_CLAIM.KEY_PREFIX}:${userId}:${key}`;
  }
}
