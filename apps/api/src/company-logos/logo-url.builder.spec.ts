import { LogoUrlBuilder } from './logo-url.builder.js';
import { S3LogoStorage } from './s3-logo-storage.js';
import type { LogoStorageSettings } from './interfaces/logo-storage-settings.interface.js';

const PUBLIC_URL = 'https://storage.example.test/company-logos';
const KEY = 'bd25bde9fc4427cd6f3babcb8f888fe6174ca48881c103e243d4c6f83f30aab6';

/** Complete settings; the builder reads only the public URL, the rest is for `S3LogoStorage`. */
const SETTINGS: LogoStorageSettings = {
  endpoint: 'https://storage.example.test',
  region: 'us-east-1',
  bucket: 'company-logos',
  publicUrl: PUBLIC_URL,
  accessKeyId: 'access-key-for-tests',
  secretAccessKey: 'secret-key-for-tests',
};

describe('LogoUrlBuilder.build', () => {
  it('returns the public address of the key with the .webp extension when storage is configured', () => {
    const builder = new LogoUrlBuilder(new S3LogoStorage(SETTINGS), PUBLIC_URL);

    expect(builder.build(KEY)).toBe(`${PUBLIC_URL}/${KEY}.webp`);
  });

  it('returns null when the application has no logo key', () => {
    const builder = new LogoUrlBuilder(new S3LogoStorage(SETTINGS), PUBLIC_URL);

    expect(builder.build(null)).toBeNull();
  });

  it('returns null for a stored key while storage is off, so no link points at an unused bucket', () => {
    const builder = new LogoUrlBuilder(new S3LogoStorage(undefined), undefined);

    expect(builder.build(KEY)).toBeNull();
  });

  it('returns null when storage is off even if a public URL was given', () => {
    const builder = new LogoUrlBuilder(
      new S3LogoStorage(undefined),
      PUBLIC_URL,
    );

    expect(builder.build(KEY)).toBeNull();
  });
});
