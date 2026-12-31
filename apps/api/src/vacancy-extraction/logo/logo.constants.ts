import { LogoImageType } from '@/logos/enums/logo-image-type.enum.js';

/** Pixel limits of a logo, inclusive. The viewer's browser still decodes the image. */
export const LOGO_IMAGE_LIMITS = {
  minSide: 32,
  maxSide: 2048,
  maxPixels: 2_000_000,
  /** Longer side divided by the shorter one. */
  maxSideRatio: 8,
  /** Scans of a progressive JPEG; each one costs the viewer a pass over the image. */
  maxJpegScans: 20,
} as const;

export const LOGO_DOWNLOAD_LIMITS = {
  maxBodyBytes: 256 * 1024,
  /** Images tried per page. Downloads are expensive, so only the best candidates are kept. */
  maxAttempts: 3,
} as const;

/** `Accept` header of an image request. */
export const LOGO_ACCEPT = Object.values(LogoImageType).join(',');

/** Declared types that are read; `image/jpg` is not registered but some servers send it. */
export const LOGO_DECLARED_TYPES: readonly string[] = [
  ...Object.values(LogoImageType),
  'image/jpg',
];
