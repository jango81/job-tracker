import { Injectable } from '@nestjs/common';
import { LogoImageType } from '@/logos/enums/logo-image-type.enum.js';
import type { ImageReader } from './interfaces/image-reader.interface.js';
import type { ImageSize } from './interfaces/image-size.interface.js';
import type { ScannedImage } from './interfaces/scanned-image.interface.js';

const SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');
/** Length, type and CRC around the data of a chunk. */
const CHUNK_OVERHEAD = 12;
const HEADER_LENGTH = 13;
/** Animation, and gain maps, which can carry a nested image. */
const REFUSED_CHUNKS: ReadonlySet<string> = new Set([
  'acTL',
  'fcTL',
  'fdAT',
  'gmAP',
  'gdAT',
]);

/**
 * Walks the chunks of a PNG up to `IEND`. Chunks are skipped by length, so compressed
 * metadata is never inflated. Animated files and gain maps are refused.
 */
@Injectable()
export class PngImageReader implements ImageReader {
  readonly type = LogoImageType.PNG;

  /** {@inheritDoc ImageReader.matches} */
  matches(bytes: Buffer): boolean {
    return bytes.subarray(0, SIGNATURE.length).equals(SIGNATURE);
  }

  /** {@inheritDoc ImageReader.read} */
  read(bytes: Buffer): ScannedImage | undefined {
    let size: ImageSize | undefined;
    let hasData = false;
    let offset = SIGNATURE.length;
    while (offset + CHUNK_OVERHEAD <= bytes.length) {
      const length = bytes.readUInt32BE(offset);
      const type = bytes.toString('latin1', offset + 4, offset + 8);
      const next = offset + CHUNK_OVERHEAD + length;
      if (next > bytes.length || REFUSED_CHUNKS.has(type)) {
        return undefined;
      }
      if (size === undefined) {
        if (type !== 'IHDR' || length !== HEADER_LENGTH) {
          return undefined;
        }
        size = {
          width: bytes.readUInt32BE(offset + 8),
          height: bytes.readUInt32BE(offset + 12),
        };
      } else if (type === 'IHDR') {
        return undefined;
      } else if (type === 'IEND') {
        return hasData ? { ...size, end: next } : undefined;
      }
      hasData ||= type === 'IDAT';
      offset = next;
    }
    return undefined;
  }
}
