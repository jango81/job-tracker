/** Limits of the company logo images. The image normaliser and its spec use them. */
export const LOGO_IMAGE_LIMITS = {
  /** Longest edge of a stored logo in pixels. Larger images are scaled down, never up. */
  maxEdgePixels: 128,
  /** Largest input the decoder accepts, in bytes. Larger downloads are refused before decoding. */
  maxInputBytes: 512 * 1024,
  /** Largest input the decoder accepts, in pixels (width times height). */
  maxInputPixels: 4_000_000,
  /** Largest stored logo in bytes. */
  maxOutputBytes: 32 * 1024,
  /** Time limit for decoding and encoding one image, in seconds. */
  processingTimeoutSeconds: 3,
  /** Largest number of JPEG scans (start-of-scan markers) accepted. A normal progressive JPEG has about 10. */
  maxJpegScans: 100,
  /** WebP quality of the single encoding attempt, from 1 to 100. */
  webpQuality: 80,
} as const;

/** Redis storage of the logos that wait for an application to be saved. */
export const LOGO_DRAFT = {
  /** Key prefix, versioned. The full key is `<keyPrefix>:<userId>:<draftId>`. */
  keyPrefix: 'logo-draft:v1',
  /** How long a draft waits for its save, in seconds (24 hours). */
  lifetimeSeconds: 24 * 60 * 60,
} as const;

/** Limit of attaching a waiting logo on save: the Redis read and the upload together. */
export const LOGO_ATTACH = {
  /** Total time limit in milliseconds. Passing it gives no logo, and the save goes on. */
  timeoutMilliseconds: 3_000,
} as const;

/** Formats the decoder may report for an input. Every other format is refused. */
export const LOGO_INPUT_FORMATS = ['png', 'jpeg', 'webp', 'gif'] as const;

/** How a stored logo is written to object storage. */
export const LOGO_STORAGE = {
  /** File extension appended to the key of a stored logo. */
  extension: 'webp',
  /** Content type sent with every upload. */
  contentType: 'image/webp',
  /** Browser cache policy. The key is a hash of the bytes, so the object never changes. */
  cacheControl: 'public, max-age=31536000, immutable',
  /** SDK attempts per request, the first one included. The caller's time limit bounds the total. */
  maxAttempts: 2,
} as const;

/**
 * libvips loader operations. All loaders are blocked first; the buffer loaders of the
 * accepted formats are then unblocked. The GIF loader is the libnsgif one.
 */
export const LIBVIPS_LOADERS = {
  /** Blocks every loader: libvips matches this name as a prefix. */
  blocked: ['VipsForeignLoad'],
  /** The buffer loaders that stay usable: PNG, JPEG, WebP and GIF. */
  allowed: [
    'VipsForeignLoadPngBuffer',
    'VipsForeignLoadJpegBuffer',
    'VipsForeignLoadWebpBuffer',
    'VipsForeignLoadNsgifBuffer',
  ],
} as const;
