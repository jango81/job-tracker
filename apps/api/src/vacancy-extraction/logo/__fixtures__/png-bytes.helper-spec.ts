import { deflateSync } from 'node:zlib';

// The name ends in `-spec.ts`: the build leaves it out, and Vitest does not run it.

export const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');

/** One chunk; the CRC stays zero, because the inspector does not check it. */
export function pngChunk(type: string, data: Buffer = Buffer.alloc(0)): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, data, Buffer.alloc(4)]);
}

export function pngHeader(width: number, height: number): Buffer {
  const data = Buffer.alloc(13);
  data.writeUInt32BE(width, 0);
  data.writeUInt32BE(height, 4);
  data.set([8, 6, 0, 0, 0], 8);
  return pngChunk('IHDR', data);
}

export const pngData = (): Buffer =>
  pngChunk('IDAT', deflateSync(Buffer.alloc(16)));

export const pngEnd = (): Buffer => pngChunk('IEND');

export function pngFile(...chunks: Buffer[]): Buffer {
  return Buffer.concat([PNG_SIGNATURE, ...chunks]);
}

/** A complete PNG; `extra` chunks go between `IHDR` and `IDAT`. */
export function png(width = 64, height = 64, ...extra: Buffer[]): Buffer {
  return pngFile(pngHeader(width, height), ...extra, pngData(), pngEnd());
}
