// The name ends in `-spec.ts`: the build leaves it out, and Vitest does not run it.

export const SOI = Buffer.from([0xff, 0xd8]);
export const EOI = Buffer.from([0xff, 0xd9]);

/** A segment with a length field. */
export function segment(
  marker: number,
  data: Buffer = Buffer.alloc(0),
): Buffer {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(data.length + 2, 2);
  return Buffer.concat([head, data]);
}

export function frame(width: number, height: number, marker = 0xc0): Buffer {
  const data = Buffer.from([8, 0, 0, 0, 0, 1, 1, 0x11, 0]);
  data.writeUInt16BE(height, 1);
  data.writeUInt16BE(width, 3);
  return segment(marker, data);
}

/** A scan header followed by entropy data with a stuffed byte and a restart marker. */
export function scan(): Buffer {
  return Buffer.concat([
    segment(0xda, Buffer.from([1, 1, 0, 0, 63, 0])),
    Buffer.from([0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56]),
  ]);
}

export function jpegFile(...parts: Buffer[]): Buffer {
  return Buffer.concat([SOI, ...parts, EOI]);
}

export function jpeg(width = 64, height = 64): Buffer {
  return jpegFile(frame(width, height), scan());
}
