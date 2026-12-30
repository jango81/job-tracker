import type { LogoImage } from '@/vacancy-extraction/logo/interfaces/logo-image.interface.js';

/**
 * Stores checked logo images. Callers depend on this class, which is also the Nest injection
 * token, and never on a storage provider.
 */
export abstract class LogoStorage {
  /** @returns `true` when storage is configured. Otherwise `store` only rejects. */
  abstract isConfigured(): boolean;

  /**
   * Uploads an image under a key derived from its content, so the same image is one object.
   *
   * @param image - A checked image.
   * @param signal - Cancels the upload; its reason is then thrown unchanged.
   * @returns The object key: the SHA-256 of the bytes as 64 lowercase hex characters.
   * @throws LogoStorageError when storage is not configured or the upload fails.
   */
  abstract store(image: LogoImage, signal: AbortSignal): Promise<string>;
}
