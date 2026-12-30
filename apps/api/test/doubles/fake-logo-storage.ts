import { createHash } from 'node:crypto';
import { LogoStorage } from '@/logos/logo-storage.js';
import type { LogoImage } from '@/vacancy-extraction/logo/interfaces/logo-image.interface.js';

/**
 * A configured `LogoStorage` double that keeps what it was given. The key is the content hash,
 * as in the real storage.
 */
export class FakeLogoStorage extends LogoStorage {
  /** Images stored so far, in order. */
  readonly stored: LogoImage[] = [];

  private failure: Error | null = null;

  /** @param failure - What every following upload rejects with. */
  failWith(failure: Error): void {
    this.failure = failure;
  }

  /** Back to successful uploads, with nothing stored. */
  reset(): void {
    this.failure = null;
    this.stored.length = 0;
  }

  /** {@inheritDoc LogoStorage.isConfigured} */
  isConfigured(): boolean {
    return true;
  }

  /** {@inheritDoc LogoStorage.store} */
  async store(image: LogoImage, _signal: AbortSignal): Promise<string> {
    if (this.failure !== null) {
      throw this.failure;
    }
    this.stored.push(image);
    return createHash('sha256').update(image.bytes).digest('hex');
  }
}
