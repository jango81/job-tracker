import type { ImageSize } from './image-size.interface.js';

/** What a reader found in a file. */
export interface ScannedImage extends ImageSize {
  /** Length of the image itself; bytes from here on do not belong to it. */
  readonly end: number;
}
