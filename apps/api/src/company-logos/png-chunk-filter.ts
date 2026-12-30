/** The eight bytes every PNG file starts with. */
const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
/** Chunk length (4 bytes) and chunk type (4 bytes) come before the chunk data. */
const CHUNK_HEADER_BYTES = 8;
/** The CRC (4 bytes) comes after the chunk data. */
const CHUNK_CRC_BYTES = 4;
/**
 * The chunks that decide the picture or its colours. Text chunks (tEXt, zTXt, iTXt), time,
 * private and other chunks are dropped. iCCP is kept because it holds the colour profile.
 */
const KEPT_CHUNK_TYPES = new Set([
  'IHDR',
  'PLTE',
  'tRNS',
  'IDAT',
  'IEND',
  'sRGB',
  'gAMA',
  'cHRM',
  'iCCP',
]);
const END_CHUNK_TYPE = 'IEND';

/**
 * Removes every PNG chunk that the picture does not need, before sharp reads the file.
 *
 * libvips inflates the compressed text chunks (zTXt and the compressed iTXt) and keeps
 * the text in memory, both while reading the header and while decoding. A few hundred
 * kilobytes of text chunks can therefore take hundreds of megabytes, and neither the pixel
 * limit nor the time limit stops that. Keeping only the chunks of the picture removes the
 * text before sharp sees it.
 *
 * The chunks that are kept are copied byte for byte, CRC included. Everything after IEND is
 * dropped. Input that does not start with the PNG signature is returned unchanged, so
 * other formats are not touched.
 */
export class PngChunkFilter {
  /**
   * @param input - Image bytes as downloaded. They are not trusted.
   * @returns The input for a non-PNG file, the PNG with only the picture chunks, or `null`
   * for a PNG whose chunks run past the end of the buffer or that has no IEND chunk.
   */
  filter(input: Buffer): Buffer | null {
    if (!input.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
      return input;
    }
    const kept: Buffer[] = [PNG_SIGNATURE];
    let offset = PNG_SIGNATURE.length;
    while (offset + CHUNK_HEADER_BYTES <= input.length) {
      const dataLength = input.readUInt32BE(offset);
      const type = input.toString('latin1', offset + 4, offset + 8);
      const end = offset + CHUNK_HEADER_BYTES + dataLength + CHUNK_CRC_BYTES;
      if (end > input.length) {
        return null;
      }
      if (KEPT_CHUNK_TYPES.has(type)) {
        kept.push(input.subarray(offset, end));
      }
      if (type === END_CHUNK_TYPE) {
        return Buffer.concat(kept);
      }
      offset = end;
    }
    return null;
  }
}
