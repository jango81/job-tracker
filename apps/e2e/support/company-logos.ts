import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Stubs for the company logos of the e2e suite. Logos are off in the e2e api (no storage settings),
// so the specs stub every logo: a draft logo in the extraction answer, and a saved logo on a card.

/** A tiny valid WebP (48 px, a dark logo on a transparent background), base64 encoded. */
export const LOGO_WEBP_BASE64 =
  'UklGRooAAABXRUJQVlA4WAoAAAAQAAAALwAALwAAQUxQSBwAAAABDzD/ERFCUdtGTJmVP6cF4MY7ov8TgNlq+aPRVlA4IEgAAAAQBQCdASowADAAPm0qkkWkIiGXGgcwQAbEtIBmLAPJAK9rSnKT8ubNEMAeinmkndQAAP7+hvY1UFvmZLaZNJ5QB2rlaW4gAAA=';

/** The same picture as the API sends a draft logo: a base64 WebP data URL. */
export const LOGO_DATA_URL = `data:image/webp;base64,${LOGO_WEBP_BASE64}`;

export const LOGO_DRAFT_ID = '7d0c2a64-3b1e-4f8a-9c57-2e4b6a1d8f90';

/** The key of a saved logo: the SHA-256 of its bytes, as the API names the file. */
export const SAVED_LOGO_KEY =
  '5f0ce5c4b2f1a9e8d7c6b5a4938271605f4e3d2c1b0a99887766554433221100';

/**
 * The address the production CSP allows for logos: the `https` source of `img-src` in
 * apps/web/vercel.json, the file Vercel and vite preview read. Taken from the file, not written here,
 * so the specs follow the CSP when the storage host changes.
 */
export function productionLogoAddress(): string {
  const file = fileURLToPath(new URL('../../web/vercel.json', import.meta.url));
  const config = JSON.parse(readFileSync(file, 'utf8')) as {
    routes: { headers?: Record<string, string> }[];
  };
  const policy = config.routes
    .map((route) => route.headers?.['Content-Security-Policy'])
    .find((value): value is string => value !== undefined);
  const imgSrc = policy
    ?.split(';')
    .map((directive) => directive.trim())
    .find((directive) => directive.startsWith('img-src '));
  const address = imgSrc
    ?.split(' ')
    .find((source) => source.startsWith('https://'));
  if (address === undefined || !address.endsWith('/company-logos/')) {
    throw new Error(
      'vercel.json must allow the company logo bucket in img-src',
    );
  }
  return address;
}

/** The public address of one saved logo, as the api builds it: the bucket path and the key. */
export function savedLogoUrl(): string {
  return `${productionLogoAddress()}${SAVED_LOGO_KEY}.webp`;
}
