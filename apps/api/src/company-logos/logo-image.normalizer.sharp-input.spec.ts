import sharp from 'sharp';
import { PngChunkFixtures } from './__fixtures__/png-chunks.helper-spec.js';
import { LogoImageNormalizer } from './logo-image.normalizer.js';

/** Every buffer that sharp was asked to read since the last reset. */
const sharpInputs = vi.hoisted(() => ({ buffers: [] as Buffer[] }));

/**
 * Wraps sharp so the test sees the bytes the normaliser hands to it. The static
 * settings (block, unblock, concurrency, cache) are copied onto the wrapper unchanged.
 */
vi.mock('sharp', async (importOriginal) => {
  const actual = (await importOriginal<typeof import('sharp')>()).default;
  const recording = (...args: Parameters<typeof actual>) => {
    const [input] = args;
    if (Buffer.isBuffer(input)) {
      sharpInputs.buffers.push(input);
    }
    return actual(...args);
  };
  return { default: Object.assign(recording, actual) };
});

const TEXT_CHUNK_COUNT = 20;
const TEXT_CHUNK_CHARACTERS = 100_000;

/** Returns the recorded sharp inputs and clears the record, so fixtures are not counted. */
const takeSharpInputs = (): Buffer[] => sharpInputs.buffers.splice(0);

/** Solid JPEG whose width differs, so two fixtures never have the same bytes. */
const solidJpeg = (width: number): Promise<Buffer> =>
  sharp({
    create: {
      width,
      height: 20,
      channels: 3,
      background: { r: 255, g: 0, b: 0 },
    },
  })
    .jpeg()
    .toBuffer();

describe('LogoImageNormalizer and the bytes it gives to sharp', () => {
  let normalizer: LogoImageNormalizer;
  let fixtures: PngChunkFixtures;

  beforeEach(() => {
    normalizer = new LogoImageNormalizer();
    fixtures = new PngChunkFixtures();
    takeSharpInputs();
  });

  it('converts a PNG with many compressed text chunks and never passes the text to sharp', async () => {
    const plain = await sharp({
      create: {
        width: 40,
        height: 20,
        channels: 3,
        background: { r: 255, g: 0, b: 0 },
      },
    })
      .png()
      .toBuffer();
    const textChunks = Array.from({ length: TEXT_CHUNK_COUNT }, () =>
      fixtures.ztxtChunk(TEXT_CHUNK_CHARACTERS),
    );
    const input = fixtures.withTextChunks(plain, textChunks, []);
    takeSharpInputs();

    const output = await normalizer.normalize(input);

    const seen = takeSharpInputs();
    expect(output).not.toBeNull();
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.filter((buffer) => buffer.includes('zTXt'))).toEqual([]);
  });

  it('does not decode an input whose signal is aborted while it waits, and converts the next one', async () => {
    const abandoned = await solidJpeg(41);
    const next = await solidJpeg(42);
    const queued = await solidJpeg(43);
    takeSharpInputs();
    const controller = new AbortController();

    const first = normalizer.normalize(queued);
    const aborted = normalizer.normalize(abandoned, controller.signal);
    controller.abort();
    const last = normalizer.normalize(next);

    expect(await aborted).toBeNull();
    expect(await first).not.toBeNull();
    expect(await last).not.toBeNull();
    const seen = takeSharpInputs();
    expect(seen.some((buffer) => buffer.equals(abandoned))).toBe(false);
    expect(seen.some((buffer) => buffer.equals(next))).toBe(true);
  });
});
