import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import {
  EOI,
  frame,
  jpeg,
  jpegFile,
  scan,
  segment,
  SOI,
} from './__fixtures__/jpeg-bytes.helper-spec.js';
import {
  png,
  pngChunk,
  pngData,
  pngEnd,
  pngFile,
  pngHeader,
  PNG_SIGNATURE,
} from './__fixtures__/png-bytes.helper-spec.js';
import {
  extendedChunk,
  losslessChunk,
  lossyChunk,
  webpChunk,
  webpFile,
} from './__fixtures__/webp-bytes.helper-spec.js';
import { LogoImageType } from '@/logos/enums/logo-image-type.enum.js';
import { ImageInspector } from './image-inspector.js';
import { JpegImageReader } from './jpeg-image.reader.js';
import { PngImageReader } from './png-image.reader.js';
import { WebpImageReader } from './webp-image.reader.js';

const inspector = new ImageInspector(
  new PngImageReader(),
  new JpegImageReader(),
  new WebpImageReader(),
);

const lossyWebp = (width = 64, height = 64): Buffer =>
  webpFile(lossyChunk(width, height));
const losslessWebp = (width = 64, height = 64): Buffer =>
  webpFile(losslessChunk(width, height));
const extendedWebp = (width = 64, height = 64): Buffer =>
  webpFile(extendedChunk(width, height), lossyChunk(width, height));

const VALID_FILES = [
  { name: 'PNG', type: LogoImageType.PNG, bytes: png() },
  { name: 'baseline JPEG', type: LogoImageType.JPEG, bytes: jpeg() },
  {
    name: 'progressive JPEG',
    type: LogoImageType.JPEG,
    bytes: jpegFile(
      segment(0xe0, Buffer.from('JFIF\0')),
      frame(64, 64, 0xc2),
      segment(0xc4, Buffer.alloc(4)),
      scan(),
      segment(0xc4, Buffer.alloc(4)),
      scan(),
    ),
  },
  { name: 'lossy WebP', type: LogoImageType.WEBP, bytes: lossyWebp() },
  { name: 'lossless WebP', type: LogoImageType.WEBP, bytes: losslessWebp() },
  { name: 'extended WebP', type: LogoImageType.WEBP, bytes: extendedWebp() },
];

/** A copy of `bytes` with a 32-bit big-endian value written at `offset`. */
function patched(bytes: Buffer, offset: number, value: number): Buffer {
  const copy = Buffer.from(bytes);
  copy.writeUInt32BE(value, offset);
  return copy;
}

/** Deterministic generator (mulberry32), so a failure can be repeated. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const used = (): number => {
  const { arrayBuffers, external } = process.memoryUsage();
  return arrayBuffers + external;
};

const scans = (count: number): Buffer[] =>
  Array.from({ length: count }, () => scan());

/** A copy of the file with one byte of its first chunk data replaced. */
function withByte(bytes: Buffer, offset: number, value: number): Buffer {
  const copy = Buffer.from(bytes);
  copy[20 + offset] = value;
  return copy;
}

describe('ImageInspector.inspect', () => {
  it.each(VALID_FILES)('accepts a $name', ({ bytes, type }) => {
    expect(inspector.inspect(bytes)).toEqual({ type, end: bytes.length });
  });

  it.each(VALID_FILES)('ends a $name before the bytes after it', (file) => {
    const bytes = Buffer.concat([file.bytes, Buffer.from('trailing data')]);

    expect(inspector.inspect(bytes)).toEqual({
      type: file.type,
      end: file.bytes.length,
    });
  });

  it.each(VALID_FILES)('refuses every truncated $name', ({ bytes }) => {
    const results = Array.from({ length: bytes.length }, (_, length) =>
      inspector.inspect(bytes.subarray(0, length)),
    );

    expect(results.filter((result) => result !== undefined)).toEqual([]);
  });

  it.each(VALID_FILES)(
    'returns without throwing for mutated copies of a $name',
    ({ bytes }) => {
      const random = seededRandom(1);
      const mutants = Array.from({ length: 2000 }, () => {
        const copy = Buffer.from(bytes);
        for (let change = 0; change < 4; change += 1) {
          copy[Math.floor(random() * copy.length)] = Math.floor(random() * 256);
        }
        return copy.subarray(0, Math.ceil(random() * copy.length));
      });

      expect(() =>
        mutants.forEach((mutant) => inspector.inspect(mutant)),
      ).not.toThrow();
    },
  );

  describe.each([
    { format: 'PNG', build: png, type: LogoImageType.PNG },
    { format: 'JPEG', build: jpeg, type: LogoImageType.JPEG },
    { format: 'lossy WebP', build: lossyWebp, type: LogoImageType.WEBP },
    { format: 'lossless WebP', build: losslessWebp, type: LogoImageType.WEBP },
    { format: 'extended WebP', build: extendedWebp, type: LogoImageType.WEBP },
  ])('size limits of a $format', ({ build, type }) => {
    it.each([
      [32, 32],
      [2048, 256],
      [256, 2048],
      [1600, 1250],
      [256, 32],
      [32, 256],
    ])('accepts %i x %i', (width, height) => {
      expect(inspector.inspect(build(width, height))?.type).toBe(type);
    });

    it.each([
      [31, 64],
      [64, 31],
      [2049, 300],
      [300, 2049],
      [1601, 1250],
      [257, 32],
      [32, 257],
    ])('refuses %i x %i', (width, height) => {
      expect(inspector.inspect(build(width, height))).toBeUndefined();
    });
  });

  it.each([
    { name: 'PNG', bytes: png(50_000, 50_000) },
    { name: 'JPEG', bytes: jpeg(50_000, 50_000) },
    { name: 'lossy WebP', bytes: lossyWebp(16_383, 16_383) },
    { name: 'lossless WebP', bytes: losslessWebp(16_384, 16_384) },
    {
      name: 'WebP canvas',
      bytes: webpFile(extendedChunk(2 ** 24, 2 ** 24), lossyChunk(64, 64)),
    },
  ])('refuses a huge size in a tiny $name', ({ bytes }) => {
    expect(bytes.length).toBeLessThan(100);
    expect(inspector.inspect(bytes)).toBeUndefined();
  });

  it.each([
    { name: 'empty input', bytes: Buffer.alloc(0) },
    { name: 'GIF', bytes: Buffer.from('GIF89a\x40\0\x40\0\0\0\0;', 'latin1') },
    { name: 'TIFF', bytes: Buffer.from('49492a0008000000', 'hex') },
    {
      name: 'AVIF',
      bytes: Buffer.from('\0\0\0\x1cftypavif\0\0\0\0avifmif1', 'latin1'),
    },
    { name: 'ICO', bytes: Buffer.from('000001000100404000000100', 'hex') },
    { name: 'SVG', bytes: Buffer.from('<svg width="64" height="64"/>') },
    { name: 'XML', bytes: Buffer.from('<?xml version="1.0"?><svg/>') },
  ])('refuses $name', ({ bytes }) => {
    expect(inspector.inspect(bytes)).toBeUndefined();
  });

  describe('PNG structure', () => {
    const header = pngHeader(64, 64);

    it.each([
      {
        name: 'an acTL chunk',
        bytes: png(64, 64, pngChunk('acTL', Buffer.alloc(8))),
      },
      { name: 'an fcTL chunk', bytes: png(64, 64, pngChunk('fcTL')) },
      { name: 'an fdAT chunk', bytes: png(64, 64, pngChunk('fdAT')) },
      { name: 'a gmAP chunk', bytes: png(64, 64, pngChunk('gmAP')) },
      { name: 'a gdAT chunk', bytes: png(64, 64, pngChunk('gdAT')) },
      { name: 'a second IHDR', bytes: png(64, 64, header) },
      { name: 'no IDAT', bytes: pngFile(header, pngEnd()) },
      { name: 'no IEND', bytes: pngFile(header, pngData()) },
      {
        name: 'a first chunk that is not IHDR',
        bytes: pngFile(pngChunk('tEXt'), header, pngData(), pngEnd()),
      },
      {
        name: 'an IHDR of another length',
        bytes: pngFile(
          pngChunk('IHDR', Buffer.alloc(14, 64)),
          pngData(),
          pngEnd(),
        ),
      },
      {
        name: 'a huge IHDR length',
        bytes: patched(png(), PNG_SIGNATURE.length, 0xffffffff),
      },
      {
        name: 'a huge chunk length',
        bytes: patched(png(), PNG_SIGNATURE.length + 25, 0xffffffff),
      },
    ])('refuses $name', ({ bytes }) => {
      expect(inspector.inspect(bytes)).toBeUndefined();
    });

    it('accepts a zTXt bomb without inflating it', () => {
      const bomb = deflateSync(Buffer.alloc(64 * 1024 * 1024), { level: 9 });
      const bytes = png(
        64,
        64,
        pngChunk('zTXt', Buffer.concat([Buffer.from('k\0\0'), bomb])),
      );
      const before = used();

      const image = inspector.inspect(bytes);

      expect(used() - before).toBeLessThan(1024 * 1024);
      expect(bytes.length).toBeLessThan(256 * 1024);
      expect(image?.type).toBe(LogoImageType.PNG);
    });

    it.each([
      'image-inspector.ts',
      'png-image.reader.ts',
      'jpeg-image.reader.ts',
      'webp-image.reader.ts',
    ])('has no way to inflate anything in %s', (file) => {
      const source = readFileSync(new URL(file, import.meta.url), 'utf8');

      expect(source).not.toContain('zlib');
    });

    it('accepts invalid compressed metadata, which it never reads', () => {
      const broken = pngChunk('zTXt', Buffer.from('k\0\0not deflate'));

      expect(inspector.inspect(png(64, 64, broken))?.type).toBe(
        LogoImageType.PNG,
      );
    });
  });

  describe('JPEG structure', () => {
    const sof = frame(64, 64);

    it('accepts 20 scans', () => {
      const bytes = jpegFile(sof, ...scans(20));

      expect(inspector.inspect(bytes)?.type).toBe(LogoImageType.JPEG);
    });

    it.each([0x02, 0xbf, 0xc8, 0xf0, 0xde])(
      'refuses the reserved marker %i',
      (marker) => {
        const bytes = jpegFile(segment(marker), sof, scan());

        expect(inspector.inspect(bytes)).toBeUndefined();
      },
    );

    it('accepts fill bytes and standalone markers', () => {
      const bytes = jpegFile(
        Buffer.from([0xff, 0xff, 0x01, 0xff, 0xd0]),
        sof,
        scan(),
        Buffer.from([0xff, 0xff]),
      );

      expect(inspector.inspect(bytes)?.type).toBe(LogoImageType.JPEG);
    });

    it('ignores the size of an embedded thumbnail', () => {
      const bytes = jpegFile(
        segment(0xe1, jpeg(3000, 3000)),
        segment(0xfe, frame(3000, 3000)),
        sof,
        scan(),
      );

      expect(inspector.inspect(bytes)?.type).toBe(LogoImageType.JPEG);
    });

    it.each([0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])(
      'refuses the frame marker %i',
      (marker) => {
        const bytes = jpegFile(frame(64, 64, marker), scan());

        expect(inspector.inspect(bytes)).toBeUndefined();
      },
    );

    it.each([
      { name: '21 scans', bytes: jpegFile(sof, ...scans(21)) },
      { name: 'a second frame', bytes: jpegFile(sof, sof, scan()) },
      { name: 'a second SOI', bytes: jpegFile(SOI, sof, scan()) },
      {
        name: 'a DNL segment',
        bytes: jpegFile(sof, scan(), segment(0xdc, Buffer.alloc(2))),
      },
      { name: 'a scan before the frame', bytes: jpegFile(scan(), sof) },
      { name: 'no scan', bytes: jpegFile(sof) },
      { name: 'no frame and no scan', bytes: jpegFile() },
      {
        name: 'a short frame',
        bytes: jpegFile(segment(0xc0, Buffer.alloc(5)), scan()),
      },
      {
        name: 'a zero segment length',
        bytes: jpegFile(Buffer.from([0xff, 0xe0, 0, 0]), sof, scan()),
      },
      {
        name: 'a segment length past the end',
        bytes: jpegFile(sof, scan(), Buffer.from([0xff, 0xe0, 0xff, 0xff])),
      },
      {
        name: 'a byte that is not a marker',
        bytes: jpegFile(Buffer.from([0x00]), sof, scan()),
      },
      {
        name: 'no EOI',
        bytes: jpegFile(sof, scan()).subarray(0, -EOI.length),
      },
    ])('refuses $name', ({ bytes }) => {
      expect(inspector.inspect(bytes)).toBeUndefined();
    });
  });

  describe('WebP structure', () => {
    const image = lossyChunk(64, 64);
    const canvas = extendedChunk(64, 64);

    it('accepts other chunks of odd length', () => {
      const bytes = webpFile(canvas, webpChunk('EXIF', Buffer.alloc(3)), image);

      expect(inspector.inspect(bytes)?.type).toBe(LogoImageType.WEBP);
    });

    it.each([
      {
        name: 'the animation flag',
        bytes: webpFile(extendedChunk(64, 64, 0x02), image),
      },
      {
        name: 'an ANIM chunk',
        bytes: webpFile(canvas, webpChunk('ANIM', Buffer.alloc(6)), image),
      },
      {
        name: 'an ANMF chunk without the flag',
        bytes: webpFile(canvas, image, webpChunk('ANMF', Buffer.alloc(16))),
      },
      {
        name: 'a canvas smaller than the frame',
        bytes: webpFile(canvas, lossyChunk(4000, 4000)),
      },
      {
        name: 'a canvas of another height',
        bytes: webpFile(extendedChunk(64, 65), image),
      },
      { name: 'two images', bytes: webpFile(image, losslessChunk(64, 64)) },
      { name: 'no image', bytes: webpFile(canvas) },
      { name: 'VP8X after the image', bytes: webpFile(image, canvas) },
      { name: 'two VP8X chunks', bytes: webpFile(canvas, canvas, image) },
      {
        name: 'a short VP8X',
        bytes: webpFile(webpChunk('VP8X', Buffer.alloc(8)), image),
      },
      { name: 'an inter frame', bytes: withByte(lossyWebp(), 0, 1) },
      { name: 'a wrong start code', bytes: withByte(lossyWebp(), 3, 0) },
      {
        name: 'a short lossy chunk',
        bytes: webpFile(webpChunk('VP8 ', Buffer.alloc(9))),
      },
      {
        name: 'a wrong lossless signature',
        bytes: withByte(losslessWebp(), 0, 0),
      },
      {
        name: 'a short lossless chunk',
        bytes: webpFile(webpChunk('VP8L', Buffer.from([0x2f, 0, 0, 0]))),
      },
      { name: 'version bits', bytes: webpFile(losslessChunk(64, 64, 1)) },
      {
        name: 'a chunk header past the RIFF end',
        bytes: webpFile(image, Buffer.alloc(4)),
      },
      {
        name: 'a huge chunk length',
        bytes: patched(lossyWebp(), 16, 0xffffffff),
      },
      {
        name: 'a huge RIFF size',
        bytes: patched(lossyWebp(), 4, 0xffffffff),
      },
    ])('refuses $name', ({ bytes }) => {
      expect(inspector.inspect(bytes)).toBeUndefined();
    });
  });

  it('needs no image library', () => {
    const manifest: { dependencies: Record<string, string> } = JSON.parse(
      readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'),
    );

    const libraries = Object.keys(manifest.dependencies).filter((name) =>
      /sharp|jimp|canvas|image|magick|squoosh/.test(name),
    );

    expect(libraries).toEqual([]);
  });
});
