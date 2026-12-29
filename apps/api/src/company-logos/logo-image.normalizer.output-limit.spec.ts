import sharp from 'sharp';
import type * as LogoConstants from './company-logos.constants.js';
import { LogoImageNormalizer } from './logo-image.normalizer.js';

/**
 * The output limit is 32 KB in production, and the worst image there gives about 28 KB, so
 * the main spec cannot show that a larger output is refused. This spec lowers the limit.
 */
const { LOW_OUTPUT_LIMIT_BYTES } = vi.hoisted(() => ({
  LOW_OUTPUT_LIMIT_BYTES: 1_024,
}));

vi.mock('./company-logos.constants.js', async (importOriginal) => {
  const actual = await importOriginal<typeof LogoConstants>();
  return {
    ...actual,
    LOGO_IMAGE_LIMITS: {
      ...actual.LOGO_IMAGE_LIMITS,
      maxOutputBytes: LOW_OUTPUT_LIMIT_BYTES,
    },
  };
});

/** Deterministic 128 x 128 RGB image with a high-frequency pattern, so its WebP is large. */
const patternedPng = (): Promise<Buffer> => {
  const values = Array.from(
    { length: 128 * 128 * 3 },
    (_, i) => (i * 37) % 256,
  );
  return sharp(Buffer.from(values), {
    raw: { width: 128, height: 128, channels: 3 },
  })
    .png()
    .toBuffer();
};

/** Solid 40 x 20 red PNG, whose WebP is far below the lowered limit. */
const smallSolidPng = (): Promise<Buffer> =>
  sharp({
    create: {
      width: 40,
      height: 20,
      channels: 3,
      background: { r: 255, g: 0, b: 0 },
    },
  })
    .png()
    .toBuffer();

describe('LogoImageNormalizer output limit', () => {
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

  it('returns null when the WebP is larger than the output limit', async () => {
    const input = await patternedPng();

    expect(await normalizer.normalize(input)).toBeNull();
  });

  it('still returns a WebP when the output fits the lowered limit', async () => {
    const input = await smallSolidPng();

    const output = await normalizeAccepted(input);

    expect((await sharp(output).metadata()).format).toBe('webp');
  });
});
