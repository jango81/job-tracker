import { LogoUrlBuilder } from '@/company-logos/logo-url.builder.js';

/** SHA-256 hex of a logo file, the stored form of a logo key. */
export const LOGO_KEY =
  'bd25bde9fc4427cd6f3babcb8f888fe6174ca48881c103e243d4c6f83f30aab6';

/** A valid 1x1 WebP image of 44 bytes. Its SHA-256 is `LOGO_KEY`. */
export const LOGO_IMAGE = Buffer.from(
  'UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=',
  'base64',
);

/** Public address of the bucket in the unit tests. */
export const LOGO_PUBLIC_URL = 'https://storage.example.test/company-logos';

/** A `LogoUrlBuilder` with logo storage on: a stored key gets a public address. */
export function buildLogoUrlBuilder(): LogoUrlBuilder {
  return new LogoUrlBuilder(LOGO_PUBLIC_URL);
}

/** A `LogoUrlBuilder` with logo storage off: every address is `null`. */
export function buildLogoUrlBuilderWithStorageOff(): LogoUrlBuilder {
  return new LogoUrlBuilder(undefined);
}
