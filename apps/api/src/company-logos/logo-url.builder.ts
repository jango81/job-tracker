import { Injectable } from '@nestjs/common';
import { LOGO_STORAGE } from './company-logos.constants.js';
import { LogoStorage } from './logo-storage.js';

/**
 * Builds the public address of a stored logo: `<S3_PUBLIC_URL>/<key>.webp`. The address is
 * computed, never stored, so a new storage address needs no data change.
 */
@Injectable()
export class LogoUrlBuilder {
  /**
   * @param storage - Tells whether logo storage is configured.
   * @param publicUrl - The public base URL of the bucket, or `undefined` when storage is off.
   */
  constructor(
    private readonly storage: LogoStorage,
    private readonly publicUrl: string | undefined,
  ) {}

  /**
   * @param key - The stored key, or `null` when the application has no logo.
   * @returns The public address, or `null` when there is no key or storage is off. A key that
   * is stored while storage is off gives `null`, so no link points at an unreachable bucket.
   */
  build(key: string | null): string | null {
    if (
      key === null ||
      !this.storage.isConfigured ||
      this.publicUrl === undefined
    ) {
      return null;
    }
    return `${this.publicUrl}/${key}.${LOGO_STORAGE.extension}`;
  }
}
