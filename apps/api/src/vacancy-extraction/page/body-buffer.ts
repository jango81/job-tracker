/**
 * Collects a response body up to a size limit. Chunks are copied into one buffer:
 * a hostile server can send megabytes in one-byte chunks, and keeping an object per
 * chunk would take hundreds of times the size of the body.
 */
export class BodyBuffer {
  private static readonly INITIAL_CAPACITY = 64 * 1024;

  private buffer: Buffer;
  private length = 0;

  /** @param maxBytes - Largest accepted body. */
  constructor(private readonly maxBytes: number) {
    this.buffer = Buffer.alloc(Math.min(BodyBuffer.INITIAL_CAPACITY, maxBytes));
  }

  /**
   * Adds a chunk.
   *
   * @param chunk - Next bytes of the body.
   * @returns `false` when the body would exceed the limit; the chunk is then not stored.
   */
  append(chunk: Buffer): boolean {
    const length = this.length + chunk.length;
    if (length > this.maxBytes) {
      return false;
    }
    if (length > this.buffer.length) {
      this.grow(length);
    }
    chunk.copy(this.buffer, this.length);
    this.length = length;
    return true;
  }

  /** @returns The bytes collected so far. */
  toBuffer(): Buffer {
    return this.buffer.subarray(0, this.length);
  }

  private grow(needed: number): void {
    const capacity = Math.min(
      Math.max(needed, this.buffer.length * 2),
      this.maxBytes,
    );
    const grown = Buffer.alloc(capacity);
    this.buffer.copy(grown, 0, 0, this.length);
    this.buffer = grown;
  }
}
