import { Injectable } from '@nestjs/common';
import { LOGO_STORAGE } from './company-logos.constants.js';

/**
 * Builds the public address of a stored logo: `<S3_PUBLIC_URL>/<key>.webp`. The address is
 * computed, never stored, so a new storage address needs no data change.
 */
@Injectable()
export class LogoUrlBuilder {
  /**
   * @param publicUrl - The public base URL of the bucket, or `undefined` exactly when logo
   * storage is off. `LogoStorageSettingsReader` returns the settings only when all six variables are
   * set, so the public URL is `undefined` whenever a credential is missing, even if the other values
   * are set.
   */
  constructor(private readonly publicUrl: string | undefined) {}

  /**
   * @param key - The stored key, or `null` when the application has no logo.
   * @returns The public address, or `null` when there is no key or storage is off. A key that
   * is stored while storage is off gives `null`, so no link points at an unreachable bucket.
   */
  build(key: string | null): string | null {
    if (key === null || this.publicUrl === undefined) {
      return null;
    }
    return `${this.publicUrl}/${key}.${LOGO_STORAGE.extension}`;
  }
}
