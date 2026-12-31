import { Injectable } from '@nestjs/common';
import { LogoImageType } from '@/logos/enums/logo-image-type.enum.js';
import type { ImageReader } from './interfaces/image-reader.interface.js';
import type { ImageSize } from './interfaces/image-size.interface.js';
import type { ScannedImage } from './interfaces/scanned-image.interface.js';
import { LOGO_IMAGE_LIMITS } from './logo.constants.js';

const PREFIX = 0xff;
const START_OF_IMAGE = 0xd8;
const END_OF_IMAGE = 0xd9;
const START_OF_SCAN = 0xda;
/** Baseline, extended and progressive Huffman frames. */
const SUPPORTED_FRAMES: ReadonlySet<number> = new Set([0xc0, 0xc1, 0xc2]);
/**
 * The only segments allowed: supported frames, tables, scans, restart interval,
 * application data and comments. `DNL`, for one, may change the height.
 */
const ALLOWED_SEGMENTS: ReadonlySet<number> = new Set([
  ...SUPPORTED_FRAMES,
  0xc4,
  START_OF_SCAN,
  0xdb,
  0xdd,
  ...Array.from({ length: 16 }, (_, index) => 0xe0 + index),
  0xfe,
]);
/** `TEM` and the restart markers have no length. */
const STANDALONE: ReadonlySet<number> = new Set([
  0x01, 0xd0, 0xd1, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7,
]);
/** Length, precision, height, width and component count. */
const MIN_FRAME_LENGTH = 8;

/**
 * Walks the segments of a JPEG up to `EOI`. `APPn` and comment segments are skipped by
 * length, so the size of an embedded thumbnail does not count.
 */
@Injectable()
export class JpegImageReader implements ImageReader {
  readonly type = LogoImageType.JPEG;

  /** {@inheritDoc ImageReader.matches} */
  matches(bytes: Buffer): boolean {
    return bytes[0] === PREFIX && bytes[1] === START_OF_IMAGE;
  }

  /** {@inheritDoc ImageReader.read} */
  read(bytes: Buffer): ScannedImage | undefined {
    let size: ImageSize | undefined;
    let scans = 0;
    let offset = 2;
    while (bytes[offset] === PREFIX) {
      // Any number of fill bytes may precede a marker.
      while (bytes[offset + 1] === PREFIX) {
        offset += 1;
      }
      const marker = bytes[offset + 1];
      offset += 2;
      if (marker === END_OF_IMAGE) {
        return size !== undefined && scans > 0
          ? { ...size, end: offset }
          : undefined;
      }
      if (STANDALONE.has(marker)) {
        continue;
      }
      if (
        marker === undefined ||
        !ALLOWED_SEGMENTS.has(marker) ||
        offset + 2 > bytes.length
      ) {
        return undefined;
      }
      const length = bytes.readUInt16BE(offset);
      if (length < 2 || offset + length > bytes.length) {
        return undefined;
      }
      if (SUPPORTED_FRAMES.has(marker)) {
        if (size !== undefined || length < MIN_FRAME_LENGTH) {
          return undefined;
        }
        size = {
          height: bytes.readUInt16BE(offset + 3),
          width: bytes.readUInt16BE(offset + 5),
        };
      }
      offset += length;
      if (marker === START_OF_SCAN) {
        scans += 1;
        if (size === undefined || scans > LOGO_IMAGE_LIMITS.maxJpegScans) {
          return undefined;
        }
        offset = this.findMarker(bytes, offset);
      }
    }
    return undefined;
  }

  /**
   * Skips the entropy-coded data of a scan. In it `FF 00` is a data byte and restart
   * markers belong to the scan.
   *
   * @returns Where the next marker starts, or the end of the bytes.
   */
  private findMarker(bytes: Buffer, start: number): number {
    let index = bytes.indexOf(PREFIX, start);
    while (index !== -1) {
      const next = bytes[index + 1] ?? END_OF_IMAGE;
      if (next !== 0 && (next < 0xd0 || next > 0xd7)) {
        return index;
      }
      index = bytes.indexOf(PREFIX, index + 2);
    }
    return bytes.length;
  }
}
