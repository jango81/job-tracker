import { Injectable } from '@nestjs/common';
import type { ImageReader } from './interfaces/image-reader.interface.js';
import type { ImageSize } from './interfaces/image-size.interface.js';
import type { InspectedImage } from './interfaces/inspected-image.interface.js';
import { JpegImageReader } from './jpeg-image.reader.js';
import { LOGO_IMAGE_LIMITS } from './logo.constants.js';
import { PngImageReader } from './png-image.reader.js';
import { WebpImageReader } from './webp-image.reader.js';

/**
 * Decides whether untrusted bytes are a still PNG, JPEG or WebP image of an acceptable
 * size. It reads headers only: nothing is decoded or inflated. It does not prove that the
 * file is intact.
 */
@Injectable()
export class ImageInspector {
  private readonly readers: readonly ImageReader[];

  constructor(
    png: PngImageReader,
    jpeg: JpegImageReader,
    webp: WebpImageReader,
  ) {
    this.readers = [png, jpeg, webp];
  }

  /**
   * Checks a file. The signature alone picks the format.
   *
   * @param bytes - Whole file.
   * @returns The format and the length of the image, or `undefined` when the file is refused.
   */
  inspect(bytes: Buffer): InspectedImage | undefined {
    const reader = this.readers.find((candidate) => candidate.matches(bytes));
    const image = reader?.read(bytes);
    return reader !== undefined && image !== undefined && this.fits(image)
      ? { type: reader.type, end: image.end }
      : undefined;
  }

  private fits({ width, height }: ImageSize): boolean {
    const { minSide, maxSide, maxPixels, maxSideRatio } = LOGO_IMAGE_LIMITS;
    const shorter = Math.min(width, height);
    const longer = Math.max(width, height);
    return (
      shorter >= minSide &&
      longer <= maxSide &&
      width * height <= maxPixels &&
      longer <= shorter * maxSideRatio
    );
  }
}
