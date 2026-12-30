import type { PageLoaderOptions } from './interfaces/page-loader-options.interface.js';

/** Injection token of {@link PageLoaderOptions}. */
export const PAGE_LOADER_OPTIONS = Symbol('PAGE_LOADER_OPTIONS');

/** Production limits of the page loader. */
export const DEFAULT_PAGE_LOADER_OPTIONS: PageLoaderOptions = {
  allowedPorts: [80, 443],
  maxUrlLength: 2048,
  maxRedirects: 3,
  maxBodyBytes: 2 * 1024 * 1024,
  // RFC 9309 asks crawlers to read at least 500 KiB.
  maxRobotsBytes: 512 * 1024,
  deadlineMs: 10_000,
};

/** Limits of the image data kept from a page, so a hostile page cannot grow it. */
export const PAGE_IMAGE_LIMITS = {
  maxImages: 300,
  maxUrlLength: 2048,
  maxTextLength: 300,
} as const;

/** Name of the loader in `robots.txt` rules. */
export const PAGE_LOADER_PRODUCT_TOKEN = 'JobTracker';

/** Name the loader introduces itself with. */
export const PAGE_LOADER_USER_AGENT = `${PAGE_LOADER_PRODUCT_TOKEN}/1.0 (vacancy autofill)`;
