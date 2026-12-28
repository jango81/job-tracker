import type { PageLoaderOptions } from './interfaces/page-loader-options.interface.js';

/** Injection token of {@link PageLoaderOptions}. */
export const PAGE_LOADER_OPTIONS = Symbol('PAGE_LOADER_OPTIONS');

/** Production limits of the page loader. */
export const DEFAULT_PAGE_LOADER_OPTIONS: PageLoaderOptions = {
  allowedPorts: [80, 443],
  maxRedirects: 3,
  maxBodyBytes: 2 * 1024 * 1024,
  deadlineMs: 10_000,
};

/** Name the loader introduces itself with. */
export const PAGE_LOADER_USER_AGENT = 'JobTracker/1.0 (vacancy autofill)';
