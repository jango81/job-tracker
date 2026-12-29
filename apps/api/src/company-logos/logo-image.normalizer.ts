import { Injectable } from '@nestjs/common';
import sharp, { type Sharp } from 'sharp';
import {
  LIBVIPS_LOADERS,
  LOGO_IMAGE_LIMITS,
  LOGO_INPUT_FORMATS,
} from './company-logos.constants.js';

/**
 * Turns an image downloaded from the internet into a small, clean WebP logo.
 *
 * The bytes are untrusted and the decoder is native code, so the class accepts the
 * input only in a narrow form. The decoder decides the format, never a header or a
 * file name: only PNG, JPEG, WebP and GIF (first frame) are decoded. Every other
 * libvips loader is blocked, so SVG, ICO, TIFF, AVIF, HEIF, PDF and raw input are refused.
 *
 * sharp settings are process-wide: the loader blocks, one thread and the disabled cache
 * apply to every sharp call in the process. The constructor applies them once. Nest
 * creates one instance per process, and repeating the same settings is harmless.
 */
@Injectable()
export class LogoImageNormalizer {
  private readonly acceptedFormats = new Set<string>(LOGO_INPUT_FORMATS);

  constructor() {
    this.configureSharp();
  }

  /**
   * Converts an image into a WebP logo that fits 128 x 128 pixels, keeps its aspect
   * ratio and transparency, is in sRGB, has no metadata and is at most 32 KB. The
   * orientation from EXIF is applied. An image is never enlarged. The same input always
   * gives the same bytes.
   *
   * Returns `null` for any input that is not an acceptable image: an unsupported or
   * unknown format, a truncated or corrupt file, an image above the input pixel limit,
   * an image that takes too long, or an output larger than 32 KB at the single quality.
   * Decoder errors are never thrown and their text is not logged, because it can
   * contain parts of the untrusted input.
   *
   * @param input - Image bytes as downloaded. They are not trusted.
   * @returns The WebP bytes, or `null` when the input is not an acceptable image.
   */
  async normalize(input: Buffer): Promise<Buffer | null> {
    try {
      if (!(await this.isAcceptedImage(input))) {
        return null;
      }
      return await this.encodeWithinLimit(input);
    } catch {
      return null;
    }
  }

  /** Applies the process-wide sharp settings: one thread, no cache, only the accepted loaders. */
  private configureSharp(): void {
    sharp.concurrency(1);
    sharp.cache(false);
    sharp.block({ operation: [...LIBVIPS_LOADERS.blocked] });
    sharp.unblock({ operation: [...LIBVIPS_LOADERS.allowed] });
  }

  /**
   * Reads only the header to learn what the decoder found in the input.
   *
   * @param input - Image bytes.
   * @returns True when the decoder reports one of the accepted formats.
   */
  private async isAcceptedImage(input: Buffer): Promise<boolean> {
    const metadata = await this.decoder(input).metadata();
    return this.acceptedFormats.has(metadata.format ?? '');
  }

  /**
   * Encodes the image once and returns the output when it fits the size limit. A larger
   * output is refused rather than re-encoded at a lower quality.
   *
   * @param input - Accepted image bytes.
   * @returns The WebP bytes, or `null` when the output is larger than `maxOutputBytes`.
   */
  private async encodeWithinLimit(input: Buffer): Promise<Buffer | null> {
    const output = await this.encode(input);
    return output.length <= LOGO_IMAGE_LIMITS.maxOutputBytes ? output : null;
  }

  /**
   * Runs the whole conversion once. The EXIF orientation is applied before scaling,
   * and the metadata is not copied to the output.
   *
   * @param input - Accepted image bytes.
   * @returns The WebP bytes.
   */
  private encode(input: Buffer): Promise<Buffer> {
    const edge = LOGO_IMAGE_LIMITS.maxEdgePixels;
    return this.decoder(input)
      .rotate()
      .resize({
        width: edge,
        height: edge,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .toColourspace('srgb')
      .webp({ quality: LOGO_IMAGE_LIMITS.webpQuality })
      .timeout({ seconds: LOGO_IMAGE_LIMITS.processingTimeoutSeconds })
      .toBuffer();
  }

  /**
   * Creates a sharp pipeline for untrusted input. It reads the first frame only and
   * stops at the first error, including a truncated file. Its pixel limit applies to
   * the header read as well.
   *
   * @param input - Image bytes.
   * @returns A sharp pipeline that is not yet run.
   */
  private decoder(input: Buffer): Sharp {
    return sharp(input, {
      failOn: 'error',
      limitInputPixels: LOGO_IMAGE_LIMITS.maxInputPixels,
    });
  }
}
