import { LogoUrlBuilder } from '@/company-logos/logo-url.builder.js';
import type { LogoStorageSettings } from '@/company-logos/interfaces/logo-storage-settings.interface.js';
import { S3LogoStorage } from '@/company-logos/s3-logo-storage.js';

/** SHA-256 hex of a logo file, the stored form of a logo key. */
export const LOGO_KEY =
  'bd25bde9fc4427cd6f3babcb8f888fe6174ca48881c103e243d4c6f83f30aab6';

/** Public address of the bucket in the unit tests. */
export const LOGO_PUBLIC_URL = 'https://storage.example.test/company-logos';

/** Complete settings: the builder reads only the public URL, the rest is for the storage. */
const SETTINGS: LogoStorageSettings = {
  endpoint: 'https://storage.example.test',
  region: 'us-east-1',
  bucket: 'company-logos',
  publicUrl: LOGO_PUBLIC_URL,
  accessKeyId: 'access-key-for-tests',
  secretAccessKey: 'secret-key-for-tests',
};

/** A `LogoUrlBuilder` with logo storage on: a stored key gets a public address. */
export function buildLogoUrlBuilder(): LogoUrlBuilder {
  return new LogoUrlBuilder(new S3LogoStorage(SETTINGS), LOGO_PUBLIC_URL);
}

/** A `LogoUrlBuilder` with logo storage off: every address is `null`. */
export function buildLogoUrlBuilderWithStorageOff(): LogoUrlBuilder {
  return new LogoUrlBuilder(new S3LogoStorage(undefined), undefined);
}
