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
  /** Start-of-scan marker (FF DA) of a JPEG. */
  private readonly jpegScanMarker = Buffer.from([0xff, 0xda]);
  /**
   * The last conversion scheduled. Each new conversion waits for it, so only one image is
   * decoded at a time. `convert` never rejects, so this chain never breaks.
   */
  private lastConversion: Promise<Buffer | null> = Promise.resolve(null);

  constructor() {
    this.configureSharp();
  }

  /**
   * Converts an image into a WebP logo that fits 128 x 128 pixels, keeps its aspect
   * ratio and transparency, is in sRGB, has no metadata and is at most 32 KB. The
   * orientation from EXIF is applied. An image is never enlarged. The same input always
   * gives the same bytes.
   *
   * Conversions run one after another in this process, so hostile images cannot fill
   * the thread pool of Node. An input above `maxInputBytes` is refused before any
   * conversion is queued.
   *
   * Returns `null` for any input that is not an acceptable image: an oversized input, an
   * unsupported or unknown format, a truncated or corrupt file, an image above the input
   * pixel limit, a JPEG with more scans than `maxJpegScans`, an image whose conversion runs
   * past the time limit, or an output larger than 32 KB at the single quality. The time
   * limit and the scan cap cover different things; see `encode` and `hasTooManyJpegScans`.
   * Decoder errors are never thrown and their text is not logged, because it can
   * contain parts of the untrusted input.
   *
   * @param input - Image bytes as downloaded. They are not trusted.
   * @returns The WebP bytes, or `null` when the input is not an acceptable image.
   */
  async normalize(input: Buffer): Promise<Buffer | null> {
    if (input.length > LOGO_IMAGE_LIMITS.maxInputBytes) {
      return null;
    }
    const conversion = this.lastConversion.then(() => this.convert(input));
    this.lastConversion = conversion;
    return conversion;
  }

  /**
   * Runs one conversion and turns every failure into `null`.
   *
   * @param input - Image bytes, not yet checked.
   * @returns The WebP bytes, or `null` when the input is not an acceptable image.
   */
  protected async convert(input: Buffer): Promise<Buffer | null> {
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
   * Reads only the header to learn what the decoder found in the input. A JPEG is then
   * checked for its number of scans, before any pixel is decoded.
   *
   * @param input - Image bytes.
   * @returns True when the decoder reports one of the accepted formats and a JPEG has
   * no more scans than the cap.
   */
  private async isAcceptedImage(input: Buffer): Promise<boolean> {
    const format = (await this.decoder(input).metadata()).format ?? '';
    if (!this.acceptedFormats.has(format)) {
      return false;
    }
    return format !== 'jpeg' || !this.hasTooManyJpegScans(input);
  }

  /**
   * Counts the start-of-scan markers of a JPEG and stops once the cap is passed. A normal
   * progressive JPEG has about 10 scans, and each one is a separate pass of the decoder.
   *
   * The time limit cannot stop the decoder while it reads these scans: libvips checks
   * the limit between processing steps, and the scans of one progressive JPEG are read
   * inside a single step. A file with tens of thousands of tiny scans can block the thread
   * pool for many seconds, so the count is checked before any pixel is decoded.
   *
   * In entropy-coded data a 0xFF byte is always followed by 0x00 or a restart marker, so
   * FF DA cannot occur there. Metadata segments can add a few false hits; the cap absorbs them.
   *
   * @param input - JPEG bytes, not yet decoded.
   * @returns True when the file has more scans than `maxJpegScans`.
   */
  private hasTooManyJpegScans(input: Buffer): boolean {
    let scans = 0;
    let index = input.indexOf(this.jpegScanMarker);
    while (index !== -1) {
      scans += 1;
      if (scans > LOGO_IMAGE_LIMITS.maxJpegScans) {
        return true;
      }
      index = input.indexOf(
        this.jpegScanMarker,
        index + this.jpegScanMarker.length,
      );
    }
    return false;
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
   * The time limit is set on this pipeline. libvips checks it between processing steps,
   * so it bounds the steps that run one after another (orientation, scaling, colour
   * conversion, WebP encoding). It does not stop a single step that is still running,
   * such as the JPEG decoder reading the scans of a progressive file. The scan cap in
   * `isAcceptedImage` covers that case.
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
