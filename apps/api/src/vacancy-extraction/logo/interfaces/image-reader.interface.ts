import type { LogoImageType } from '@/logos/enums/logo-image-type.enum.js';
import type { ScannedImage } from './scanned-image.interface.js';

/**
 * Reads the structure of one image format. It decodes and copies nothing, and it never
 * throws: the bytes are untrusted.
 */
export interface ImageReader {
  readonly type: LogoImageType;

  /** @returns Whether the bytes start with the signature of the format. */
  matches(bytes: Buffer): boolean;

  /**
   * @param bytes - Bytes that `matches` accepted.
   * @returns The declared size and where the file ends, or `undefined` when the file is refused.
   */
  read(bytes: Buffer): ScannedImage | undefined;
}
