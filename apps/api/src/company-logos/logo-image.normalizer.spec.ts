import sharp from 'sharp';
import { LOGO_IMAGE_LIMITS } from './company-logos.constants.js';
import { LogoImageNormalizer } from './logo-image.normalizer.js';

const RED = { r: 255, g: 0, b: 0, alpha: 1 };
const BLUE = { r: 0, g: 0, b: 255, alpha: 1 };
const TIFF_MAGIC = Buffer.from([0x49, 0x49, 0x2a, 0x00]);
const AVIF_BRAND = Buffer.from('ftypavif');
const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const ICO_HEADER = Buffer.from([0x00, 0x00, 0x01, 0x00, 0x01, 0x00]);
const PIXEL_LIMIT_EXCEEDING_SIZE = { width: 2500, height: 2000 };
const SOS_MARKER = Buffer.from([0xff, 0xda]);
const EOI_MARKER = Buffer.from([0xff, 0xd9]);
/** Offsets from the FF DA marker of a start-of-scan segment. */
const SOS_OFFSET = {
  componentCount: 4,
  spectralStart: 7,
  spectralEnd: 8,
  successiveApproximation: 9,
} as const;
/** Scans in the repeated fixture: far above the cap, so the test proves the cap, not the decoder. */
const REPEATED_SCAN_COUNT = 1_000;

/** Solid-colour canvas, not yet encoded. */
const solidCanvas = (width: number, height: number, color = RED) =>
  sharp({
    create: { width, height, channels: 3, background: color },
  });

/** Deterministic pseudo-random RGBA pixels (xorshift32), so the fixture never changes. */
const noisyRgbaPixels = (width: number, height: number): Buffer => {
  const pixels = Buffer.alloc(width * height * 4);
  let state = 987654321;
  for (let i = 0; i < pixels.length; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    pixels[i] = state & 0xff;
  }
  return pixels;
};

/** Noisy 128 x 128 PNG with alpha. Its WebP at quality 80 is about 28 KB. */
const buildNoisyPng = (): Promise<Buffer> =>
  sharp(noisyRgbaPixels(128, 128), {
    raw: { width: 128, height: 128, channels: 4 },
  })
    .png()
    .toBuffer();

/** Two-frame GIF: a red frame, then a blue frame, both 8 x 8. */
const buildTwoFrameGif = async (): Promise<Buffer> => {
  const redFrame = await solidCanvas(8, 8, RED).raw().toBuffer();
  const blueFrame = await solidCanvas(8, 8, BLUE).raw().toBuffer();
  return sharp(Buffer.concat([redFrame, blueFrame]), {
    raw: { width: 8, height: 16, channels: 3, pageHeight: 8 },
  })
    .gif()
    .toBuffer();
};

/** Minimal ICO file with one PNG entry, which is how modern ICO files store icons. */
const buildIco = async (): Promise<Buffer> => {
  const png = await solidCanvas(1, 1).png().toBuffer();
  const entry = Buffer.alloc(16);
  entry.writeUInt8(1, 0); // width
  entry.writeUInt8(1, 1); // height
  entry.writeUInt16LE(1, 4); // planes
  entry.writeUInt16LE(32, 6); // bits per pixel
  entry.writeUInt32LE(png.length, 8); // image size
  entry.writeUInt32LE(ICO_HEADER.length + entry.length, 12); // image offset
  return Buffer.concat([ICO_HEADER, entry, png]);
};

/** Reads the decoded pixels of a WebP so the test can compare literal values. */
const decodePixels = (image: Buffer) =>
  sharp(image).raw().toBuffer({ resolveWithObject: true });

/** Byte offsets of every start-of-scan marker (FF DA) in a JPEG. */
const findScanStarts = (jpeg: Buffer): number[] => {
  const starts: number[] = [];
  let index = jpeg.indexOf(SOS_MARKER);
  while (index !== -1) {
    starts.push(index);
    index = jpeg.indexOf(SOS_MARKER, index + SOS_MARKER.length);
  }
  return starts;
};

/**
 * Builds a JPEG that has the scans of a progressive JPEG up to the second one, then
 * `repeatCount` copies of the second scan, then EOI. The copies keep the single component
 * of the second scan and get the spectral selection Ss=1, Se=63, AhAl=0, so each copy is
 * a small AC scan that the decoder must still read one by one.
 *
 * @param progressive - A progressive JPEG whose second scan has one component.
 * @param repeatCount - Number of copies of the second scan.
 * @returns The JPEG bytes.
 */
const buildRepeatedScanJpeg = (
  progressive: Buffer,
  repeatCount: number,
): Buffer => {
  const [, secondScan, thirdScan] = findScanStarts(progressive);
  const scan = Buffer.from(progressive.subarray(secondScan, thirdScan));
  expect(scan[SOS_OFFSET.componentCount]).toBe(1);
  scan[SOS_OFFSET.spectralStart] = 1;
  scan[SOS_OFFSET.spectralEnd] = 63;
  scan[SOS_OFFSET.successiveApproximation] = 0;
  const copies = Array.from({ length: repeatCount }, () => scan);
  return Buffer.concat([
    progressive.subarray(0, secondScan),
    ...copies,
    EOI_MARKER,
  ]);
};

describe('LogoImageNormalizer.normalize', () => {
  let normalizer: LogoImageNormalizer;

  beforeEach(() => {
    normalizer = new LogoImageNormalizer();
  });

  /** Normalises an input that must be accepted; fails with a clear message otherwise. */
  const normalizeAccepted = async (input: Buffer): Promise<Buffer> => {
    const output = await normalizer.normalize(input);
    if (output === null) {
      throw new Error('expected a WebP image, got null');
    }
    return output;
  };

  describe('accepted formats', () => {
    it('returns a WebP for a PNG input', async () => {
      const input = await solidCanvas(40, 20).png().toBuffer();

      const output = await normalizeAccepted(input);

      expect((await sharp(output).metadata()).format).toBe('webp');
    });

    it('returns a WebP for a JPEG input', async () => {
      const input = await solidCanvas(40, 20).jpeg().toBuffer();

      const output = await normalizeAccepted(input);

      expect((await sharp(output).metadata()).format).toBe('webp');
    });

    it('returns a WebP for a progressive JPEG within the scan cap', async () => {
      const input = await solidCanvas(40, 20)
        .jpeg({ progressive: true })
        .toBuffer();
      expect((await sharp(input).metadata()).isProgressive).toBe(true);
      expect(findScanStarts(input).length).toBeLessThanOrEqual(
        LOGO_IMAGE_LIMITS.maxJpegScans,
      );

      const output = await normalizeAccepted(input);

      expect((await sharp(output).metadata()).format).toBe('webp');
    });

    it('returns a WebP for a WebP input', async () => {
      const input = await solidCanvas(40, 20).webp().toBuffer();

      const output = await normalizeAccepted(input);

      expect((await sharp(output).metadata()).format).toBe('webp');
    });

    it('returns a WebP for a GIF input', async () => {
      const input = await solidCanvas(40, 20).gif().toBuffer();

      const output = await normalizeAccepted(input);

      expect((await sharp(output).metadata()).format).toBe('webp');
    });
  });

  describe('size and shape', () => {
    it('scales a large image down to fit 128 px and keeps the aspect ratio', async () => {
      const input = await solidCanvas(400, 200).png().toBuffer();

      const output = await normalizeAccepted(input);

      const metadata = await sharp(output).metadata();
      expect(metadata.width).toBe(128);
      expect(metadata.height).toBe(64);
    });

    it('does not enlarge a small image', async () => {
      const input = await solidCanvas(40, 20).png().toBuffer();

      const output = await normalizeAccepted(input);

      const metadata = await sharp(output).metadata();
      expect(metadata.width).toBe(40);
      expect(metadata.height).toBe(20);
    });

    it('keeps transparent pixels transparent', async () => {
      const input = await sharp({
        create: {
          width: 4,
          height: 4,
          channels: 4,
          background: { r: 255, g: 0, b: 0, alpha: 0 },
        },
      })
        .png()
        .toBuffer();

      const output = await normalizeAccepted(input);

      const { data, info } = await decodePixels(output);
      expect(info.channels).toBe(4);
      expect(data[3]).toBe(0);
    });

    it('converts the output to sRGB', async () => {
      const input = await solidCanvas(20, 10)
        .toColourspace('b-w')
        .png()
        .toBuffer();

      const output = await normalizeAccepted(input);

      expect((await sharp(output).metadata()).space).toBe('srgb');
    });

    it('keeps only the first frame of an animated GIF', async () => {
      const input = await buildTwoFrameGif();
      expect((await sharp(input, { animated: true }).metadata()).pages).toBe(2);

      const output = await normalizeAccepted(input);

      const { data, info } = await decodePixels(output);
      expect(info.height).toBe(8);
      expect(data[0]).toBeGreaterThan(200);
      expect(data[2]).toBeLessThan(50);
    });

    it('applies the EXIF orientation before scaling', async () => {
      // A 20 x 10 picture tagged as rotated 90 degrees displays as 10 x 20.
      const input = await solidCanvas(20, 10)
        .withMetadata({ orientation: 6 })
        .jpeg()
        .toBuffer();

      const output = await normalizeAccepted(input);

      const metadata = await sharp(output).metadata();
      expect(metadata.width).toBe(10);
      expect(metadata.height).toBe(20);
    });

    it('removes EXIF, ICC and XMP metadata from the output', async () => {
      const input = await solidCanvas(20, 10)
        .withMetadata({ orientation: 6, icc: 'srgb' })
        .jpeg()
        .toBuffer();
      expect((await sharp(input).metadata()).icc).toBeDefined();

      const output = await normalizeAccepted(input);

      const metadata = await sharp(output).metadata();
      expect(metadata.exif).toBeUndefined();
      expect(metadata.icc).toBeUndefined();
      expect(metadata.xmp).toBeUndefined();
    });

    it('returns at most 32 KB for a noisy image', async () => {
      const input = await buildNoisyPng();

      const output = await normalizeAccepted(input);

      expect(output.length).toBeLessThanOrEqual(
        LOGO_IMAGE_LIMITS.maxOutputBytes,
      );
    });

    it('returns the same bytes for the same input', async () => {
      const input = await buildNoisyPng();

      const first = await normalizer.normalize(input);
      const second = await normalizer.normalize(input);

      expect(second).toEqual(first);
    });
  });

  describe('sharp process settings', () => {
    it('limits sharp to one thread', () => {
      expect(sharp.concurrency()).toBe(1);
    });

    it('turns the sharp cache off', () => {
      expect(sharp.cache()).toMatchObject({
        memory: { max: 0 },
        files: { max: 0 },
        items: { max: 0 },
      });
    });

    it('makes sharp refuse to load SVG once the normalizer exists', async () => {
      const svg = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>',
      );

      await expect(sharp(svg).metadata()).rejects.toThrow();
    });
  });

  describe('refused inputs', () => {
    it('returns null for an SVG image', async () => {
      const input = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>',
      );

      expect(await normalizer.normalize(input)).toBeNull();
    });

    it('returns null for SVG bytes behind a PNG signature', async () => {
      const input = Buffer.concat([
        PNG_SIGNATURE,
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
      ]);

      expect(await normalizer.normalize(input)).toBeNull();
    });

    it('returns null for a TIFF image', async () => {
      const input = await solidCanvas(20, 10).tiff().toBuffer();
      expect(input.subarray(0, 4)).toEqual(TIFF_MAGIC);

      expect(await normalizer.normalize(input)).toBeNull();
    });

    it('returns null for an AVIF image', async () => {
      const input = await solidCanvas(20, 10).avif().toBuffer();
      expect(input.subarray(4, 12)).toEqual(AVIF_BRAND);

      expect(await normalizer.normalize(input)).toBeNull();
    });

    it('returns null for an ICO file', async () => {
      const input = await buildIco();
      expect(input.subarray(0, 6)).toEqual(ICO_HEADER);

      expect(await normalizer.normalize(input)).toBeNull();
    });

    it('returns null for an HTML page', async () => {
      const input = Buffer.from('<!doctype html><html><body>hi</body></html>');

      expect(await normalizer.normalize(input)).toBeNull();
    });

    it('returns null for an empty buffer', async () => {
      expect(await normalizer.normalize(Buffer.alloc(0))).toBeNull();
    });

    it('returns null for a truncated PNG', async () => {
      const complete = await buildNoisyPng();
      const input = complete.subarray(0, Math.floor(complete.length / 2));

      expect(await normalizer.normalize(input)).toBeNull();
    });

    it('returns null for a truncated JPEG', async () => {
      const complete = await solidCanvas(400, 200).jpeg().toBuffer();
      const input = complete.subarray(0, Math.floor(complete.length / 2));

      expect(await normalizer.normalize(input)).toBeNull();
    });

    it('returns null for a progressive JPEG with more scans than the scan cap', async () => {
      const progressive = await solidCanvas(40, 20)
        .jpeg({ progressive: true })
        .toBuffer();
      const input = buildRepeatedScanJpeg(progressive, REPEATED_SCAN_COUNT);
      expect(findScanStarts(input).length).toBeGreaterThan(
        LOGO_IMAGE_LIMITS.maxJpegScans,
      );

      expect(await normalizer.normalize(input)).toBeNull();
    });

    it('returns null for an image above the input pixel limit', async () => {
      const input = await solidCanvas(
        PIXEL_LIMIT_EXCEEDING_SIZE.width,
        PIXEL_LIMIT_EXCEEDING_SIZE.height,
      )
        .png()
        .toBuffer();
      expect((await sharp(input).metadata()).width).toBe(
        PIXEL_LIMIT_EXCEEDING_SIZE.width,
      );

      expect(await normalizer.normalize(input)).toBeNull();
    });
  });
});

/** Records when each conversion starts and ends, and holds the conversion of one input until released. */
class HoldingNormalizer extends LogoImageNormalizer {
  /** Conversions in the order they started and ended. */
  readonly events: string[] = [];
  /** The input whose conversion waits for `release`. */
  heldInput: Buffer | undefined;
  private releaseHeld: () => void = () => undefined;
  private readonly heldMayEnd = new Promise<void>((resolve) => {
    this.releaseHeld = resolve;
  });

  /** Lets the held conversion run to its end. */
  release(): void {
    this.releaseHeld();
  }

  protected override async convert(input: Buffer): Promise<Buffer | null> {
    const name = input === this.heldInput ? 'first' : 'second';
    this.events.push(`start ${name}`);
    if (input === this.heldInput) {
      await this.heldMayEnd;
    }
    const output = await super.convert(input);
    this.events.push(`end ${name}`);
    return output;
  }
}

describe('LogoImageNormalizer conversion queue', () => {
  it('starts the second conversion only after the first one ended', async () => {
    const normalizer = new HoldingNormalizer();
    const firstInput = await solidCanvas(10, 10).png().toBuffer();
    const secondInput = await solidCanvas(12, 12).png().toBuffer();
    normalizer.heldInput = firstInput;

    const first = normalizer.normalize(firstInput);
    const second = normalizer.normalize(secondInput);
    // Lets every pending promise settle. The first conversion is still held, so a second
    // conversion that had started at once would already be in `events`.
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(normalizer.events).toEqual(['start first']);

    normalizer.release();
    await Promise.all([first, second]);
    expect(normalizer.events).toEqual([
      'start first',
      'end first',
      'start second',
      'end second',
    ]);
  });

  it('still converts the next image after a refused one', async () => {
    const normalizer = new LogoImageNormalizer();
    const validPng = await solidCanvas(40, 20).png().toBuffer();

    const [refused, accepted] = await Promise.all([
      normalizer.normalize(Buffer.from('<html>not an image</html>')),
      normalizer.normalize(validPng),
    ]);

    expect(refused).toBeNull();
    if (accepted === null) {
      throw new Error('expected a WebP image, got null');
    }
    expect((await sharp(accepted).metadata()).format).toBe('webp');
  });

  it('refuses an input above the byte limit without starting a conversion', async () => {
    const normalizer = new HoldingNormalizer();
    const oversized = Buffer.alloc(LOGO_IMAGE_LIMITS.maxInputBytes + 1);

    expect(await normalizer.normalize(oversized)).toBeNull();
    expect(normalizer.events).toEqual([]);
  });
});
