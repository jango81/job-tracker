import { Injectable } from '@nestjs/common';
import { LogoImageType } from '@/logos/enums/logo-image-type.enum.js';
import type { ImageReader } from './interfaces/image-reader.interface.js';
import type { ImageSize } from './interfaces/image-size.interface.js';
import type { ScannedImage } from './interfaces/scanned-image.interface.js';

/** `RIFF`, the file size and `WEBP`. */
const FILE_HEADER_LENGTH = 12;
/** Type and size of a chunk. */
const CHUNK_HEADER_LENGTH = 8;
const EXTENDED_LENGTH = 10;
const ANIMATION_FLAG = 0x02;
const ANIMATION_CHUNKS: ReadonlySet<string> = new Set(['ANIM', 'ANMF']);
const LOSSY_HEADER_LENGTH = 10;
const LOSSY_START_CODE = 0x2a019d;
const LOSSLESS_HEADER_LENGTH = 5;
const LOSSLESS_SIGNATURE = 0x2f;
const FOURTEEN_BITS = 0x3fff;

/**
 * Walks the chunks of a WebP file. It accepts one still image; the canvas of an extended
 * file must match it, or a small canvas could hide a huge frame.
 */
@Injectable()
export class WebpImageReader implements ImageReader {
  readonly type = LogoImageType.WEBP;

  /** {@inheritDoc ImageReader.matches} */
  matches(bytes: Buffer): boolean {
    return (
      bytes.length >= FILE_HEADER_LENGTH &&
      bytes.toString('latin1', 0, 4) === 'RIFF' &&
      bytes.toString('latin1', 8, 12) === 'WEBP'
    );
  }

  /** {@inheritDoc ImageReader.read} */
  read(bytes: Buffer): ScannedImage | undefined {
    const end = CHUNK_HEADER_LENGTH + bytes.readUInt32LE(4);
    if (end > bytes.length) {
      return undefined;
    }
    let canvas: ImageSize | undefined;
    let frame: ImageSize | undefined;
    let offset = FILE_HEADER_LENGTH;
    while (offset < end) {
      const data = offset + CHUNK_HEADER_LENGTH;
      if (data > end) {
        return undefined;
      }
      const type = bytes.toString('latin1', offset, offset + 4);
      const length = bytes.readUInt32LE(offset + 4);
      // A chunk of odd length is followed by a padding byte.
      const next = data + length + (length % 2);
      if (next > end || ANIMATION_CHUNKS.has(type)) {
        return undefined;
      }
      if (type === 'VP8X') {
        // Only as the first chunk, so there is at most one.
        if (offset !== FILE_HEADER_LENGTH) {
          return undefined;
        }
        canvas = this.readCanvas(bytes, data, length);
        if (canvas === undefined) {
          return undefined;
        }
      } else if (type === 'VP8 ' || type === 'VP8L') {
        if (frame !== undefined) {
          return undefined;
        }
        frame =
          type === 'VP8 '
            ? this.readLossy(bytes, data, length)
            : this.readLossless(bytes, data, length);
        if (frame === undefined) {
          return undefined;
        }
      }
      offset = next;
    }
    const matchesCanvas =
      canvas === undefined ||
      (canvas.width === frame?.width && canvas.height === frame.height);
    return matchesCanvas && frame !== undefined ? { ...frame, end } : undefined;
  }

  private readCanvas(
    bytes: Buffer,
    data: number,
    length: number,
  ): ImageSize | undefined {
    if (
      length !== EXTENDED_LENGTH ||
      (bytes.readUInt8(data) & ANIMATION_FLAG) !== 0
    ) {
      return undefined;
    }
    return {
      width: bytes.readUIntLE(data + 4, 3) + 1,
      height: bytes.readUIntLE(data + 7, 3) + 1,
    };
  }

  /** Lossy bitstream: it must start with a key frame. */
  private readLossy(
    bytes: Buffer,
    data: number,
    length: number,
  ): ImageSize | undefined {
    if (
      length < LOSSY_HEADER_LENGTH ||
      (bytes.readUInt8(data) & 1) !== 0 ||
      bytes.readUIntLE(data + 3, 3) !== LOSSY_START_CODE
    ) {
      return undefined;
    }
    return {
      width: bytes.readUInt16LE(data + 6) & FOURTEEN_BITS,
      height: bytes.readUInt16LE(data + 8) & FOURTEEN_BITS,
    };
  }

  private readLossless(
    bytes: Buffer,
    data: number,
    length: number,
  ): ImageSize | undefined {
    if (
      length < LOSSLESS_HEADER_LENGTH ||
      bytes.readUInt8(data) !== LOSSLESS_SIGNATURE
    ) {
      return undefined;
    }
    // 14 bits of width - 1, 14 of height - 1, the alpha flag and 3 version bits.
    const bits = bytes.readUInt32LE(data + 1);
    if (bits >>> 29 !== 0) {
      return undefined;
    }
    return {
      width: (bits & FOURTEEN_BITS) + 1,
      height: ((bits >>> 14) & FOURTEEN_BITS) + 1,
    };
  }
}
