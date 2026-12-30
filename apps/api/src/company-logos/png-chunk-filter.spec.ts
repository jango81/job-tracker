import sharp from 'sharp';
import { PngChunkFixtures } from './__fixtures__/png-chunks.helper-spec.js';
import { PngChunkFilter } from './png-chunk-filter.js';

const ZTXT_TYPE = 'zTXt';
const IEND_LENGTH_BYTES = 12;
const IHDR_LENGTH_OFFSET = 8;
const HUGE_CHUNK_LENGTH = 0xfffffff0;
const TRUNCATED_INSIDE_TEXT_CHUNK = 10;
const TEXT_CHUNK_CHARACTERS = 1_000;

/** Decoded pixels, so the test compares the picture and not the bytes. */
const decodePixels = (image: Buffer) =>
  sharp(image).raw().toBuffer({ resolveWithObject: true });

/** A 40 x 20 red PNG with no text chunks. */
const plainPng = (): Promise<Buffer> =>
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

describe('PngChunkFilter.filter', () => {
  let filter: PngChunkFilter;
  let fixtures: PngChunkFixtures;

  beforeEach(() => {
    filter = new PngChunkFilter();
    fixtures = new PngChunkFixtures();
  });

  /** Filters a PNG that must be kept; fails with a clear message when it is refused. */
  const filterKept = (input: Buffer): Buffer => {
    const kept = filter.filter(input);
    if (kept === null) {
      throw new Error('expected the PNG to be kept, got null');
    }
    return kept;
  };

  it('removes the text chunks before and after the picture data and keeps the pixels', async () => {
    const plain = await plainPng();
    const input = fixtures.withTextChunks(
      plain,
      [fixtures.ztxtChunk(TEXT_CHUNK_CHARACTERS)],
      [fixtures.ztxtChunk(TEXT_CHUNK_CHARACTERS)],
    );
    expect(fixtures.chunkTypes(input)).toContain(ZTXT_TYPE);

    const filtered = filterKept(input);

    expect(fixtures.chunkTypes(filtered)).toEqual(['IHDR', 'IDAT', 'IEND']);
    expect(await decodePixels(filtered)).toEqual(await decodePixels(plain));
  });

  it('keeps the palette and transparency of a palette PNG', async () => {
    const palette = await sharp({
      create: {
        width: 4,
        height: 4,
        channels: 4,
        background: { r: 0, g: 0, b: 255, alpha: 0.5 },
      },
    })
      .png({ palette: true })
      .toBuffer();
    expect(fixtures.chunkTypes(palette)).toEqual(
      expect.arrayContaining(['PLTE', 'tRNS']),
    );

    const filtered = filterKept(palette);

    expect(fixtures.chunkTypes(filtered)).toEqual(
      expect.arrayContaining(['PLTE', 'tRNS']),
    );
    expect(await decodePixels(filtered)).toEqual(await decodePixels(palette));
  });

  it('returns null for a chunk that runs past the end of the buffer', async () => {
    const input = fixtures.withTextChunks(
      await plainPng(),
      [fixtures.ztxtChunk(TEXT_CHUNK_CHARACTERS)],
      [],
    );
    const truncated = input.subarray(
      0,
      input.indexOf(ZTXT_TYPE) + TRUNCATED_INSIDE_TEXT_CHUNK,
    );

    expect(filter.filter(truncated)).toBeNull();
  });

  it('returns null when a chunk length points past the end of the buffer', async () => {
    const input = Buffer.from(await plainPng());
    input.writeUInt32BE(HUGE_CHUNK_LENGTH, IHDR_LENGTH_OFFSET);

    expect(filter.filter(input)).toBeNull();
  });

  it('returns null when the IEND chunk is missing', async () => {
    const plain = await plainPng();
    const withoutIend = plain.subarray(0, plain.length - IEND_LENGTH_BYTES);

    expect(filter.filter(withoutIend)).toBeNull();
  });

  it('returns a non-PNG input unchanged', async () => {
    const jpeg = await sharp({
      create: {
        width: 40,
        height: 20,
        channels: 3,
        background: { r: 255, g: 0, b: 0 },
      },
    })
      .jpeg()
      .toBuffer();

    expect(filter.filter(jpeg)).toBe(jpeg);
  });
});
