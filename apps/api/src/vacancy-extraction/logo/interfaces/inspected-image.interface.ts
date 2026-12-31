import type { LogoImageType } from '@/logos/enums/logo-image-type.enum.js';

/** A file that passed the checks. */
export interface InspectedImage {
  readonly type: LogoImageType;
  /** Length of the image itself; bytes from here on do not belong to it. */
  readonly end: number;
}
