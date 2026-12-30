// The name ends in `-spec.ts`: the build leaves it out, and Vitest does not run it.

/** One chunk, padded to an even length. */
export function webpChunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.write(type, 0, 'latin1');
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, Buffer.alloc(data.length % 2)]);
}

export function webpFile(...chunks: Buffer[]): Buffer {
  const body = Buffer.concat([Buffer.from('WEBP'), ...chunks]);
  return webpChunk('RIFF', body);
}

export function lossyChunk(width: number, height: number): Buffer {
  const data = Buffer.from([0, 0, 0, 0x9d, 0x01, 0x2a, 0, 0, 0, 0]);
  data.writeUInt16LE(width, 6);
  data.writeUInt16LE(height, 8);
  return webpChunk('VP8 ', data);
}

export function losslessChunk(
  width: number,
  height: number,
  version = 0,
): Buffer {
  const data = Buffer.from([0x2f, 0, 0, 0, 0]);
  const bits = (width - 1) | ((height - 1) << 14) | (version << 29);
  data.writeUInt32LE(bits >>> 0, 1);
  return webpChunk('VP8L', data);
}

export function extendedChunk(
  width: number,
  height: number,
  flags = 0,
): Buffer {
  const data = Buffer.alloc(10);
  data.writeUInt8(flags, 0);
  data.writeUIntLE(width - 1, 4, 3);
  data.writeUIntLE(height - 1, 7, 3);
  return webpChunk('VP8X', data);
}
