import { crc32, deflateSync } from 'node:zlib';

/** The eight bytes every PNG file starts with. */
const SIGNATURE_BYTES = 8;
/** Length, type and CRC of a chunk: the bytes around the chunk data. */
const CHUNK_OVERHEAD_BYTES = 12;
const ZTXT_TYPE = 'zTXt';
const IDAT_TYPE = 'IDAT';
const IEND_TYPE = 'IEND';

/** One PNG chunk: its type and its whole bytes, length, type, data and CRC. */
export interface PngChunk {
  type: string;
  bytes: Buffer;
}

/** The bytes of each chunk, in the same order. */
const chunkBytes = (chunks: PngChunk[]): Buffer[] =>
  chunks.map((chunk) => chunk.bytes);

/**
 * Builds PNG chunks and PNG files with extra text chunks, for the tests of the PNG chunk
 * filter and of the normaliser. Test-only: never imported by production code.
 */
export class PngChunkFixtures {
  /**
   * A compressed text chunk (zTXt) whose text is `textLength` characters long. Its
   * compressed size is small, but libvips inflates it to the full length.
   *
   * @param textLength - Length of the text before compression.
   * @returns The chunk bytes, with a correct CRC.
   */
  ztxtChunk(textLength: number): Buffer {
    const text = deflateSync(Buffer.alloc(textLength, 'a'));
    return this.buildChunk(
      ZTXT_TYPE,
      Buffer.concat([Buffer.from('Comment\0\0', 'latin1'), text]),
    );
  }

  /**
   * Splits a PNG into its chunks by reading the length fields only.
   *
   * @param png - PNG bytes.
   * @returns The chunks in file order.
   */
  splitChunks(png: Buffer): PngChunk[] {
    const chunks: PngChunk[] = [];
    let offset = SIGNATURE_BYTES;
    while (offset < png.length) {
      const end = offset + CHUNK_OVERHEAD_BYTES + png.readUInt32BE(offset);
      chunks.push({
        type: png.toString('latin1', offset + 4, offset + 8),
        bytes: png.subarray(offset, end),
      });
      offset = end;
    }
    return chunks;
  }

  /**
   * @param png - PNG bytes.
   * @returns The chunk types in file order.
   */
  chunkTypes(png: Buffer): string[] {
    return this.splitChunks(png).map((chunk) => chunk.type);
  }

  /**
   * Puts the given chunks before the first IDAT and before IEND of a PNG.
   *
   * @param png - A PNG with one or more IDAT chunks, ending with IEND.
   * @param textBefore - Chunks inserted before the picture data.
   * @param textAfter - Chunks inserted after the picture data, before IEND.
   * @returns The new PNG bytes.
   */
  withTextChunks(
    png: Buffer,
    textBefore: Buffer[],
    textAfter: Buffer[],
  ): Buffer {
    const chunks = this.splitChunks(png);
    const firstData = chunks.findIndex((chunk) => chunk.type === IDAT_TYPE);
    const iend = chunks.findIndex((chunk) => chunk.type === IEND_TYPE);
    return Buffer.concat([
      png.subarray(0, SIGNATURE_BYTES),
      ...chunkBytes(chunks.slice(0, firstData)),
      ...textBefore,
      ...chunkBytes(chunks.slice(firstData, iend)),
      ...textAfter,
      ...chunkBytes(chunks.slice(iend)),
    ]);
  }

  /** Builds a chunk with a correct CRC over its type and data. */
  private buildChunk(type: string, data: Buffer): Buffer {
    const typeBytes = Buffer.from(type, 'latin1');
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])));
    return Buffer.concat([length, typeBytes, data, crc]);
  }
}
