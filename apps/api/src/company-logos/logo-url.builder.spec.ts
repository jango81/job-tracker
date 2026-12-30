import { LogoUrlBuilder } from './logo-url.builder.js';

const PUBLIC_URL = 'https://storage.example.test/company-logos';
const KEY = 'bd25bde9fc4427cd6f3babcb8f888fe6174ca48881c103e243d4c6f83f30aab6';

describe('LogoUrlBuilder.build', () => {
  it('returns the public address of the key with the .webp extension when storage is configured', () => {
    const builder = new LogoUrlBuilder(PUBLIC_URL);

    expect(builder.build(KEY)).toBe(`${PUBLIC_URL}/${KEY}.webp`);
  });

  it('returns null when the application has no logo key', () => {
    const builder = new LogoUrlBuilder(PUBLIC_URL);

    expect(builder.build(null)).toBeNull();
  });

  it('returns null for a stored key while storage is off, so no link points at an unused bucket', () => {
    const builder = new LogoUrlBuilder(undefined);

    expect(builder.build(KEY)).toBeNull();
  });
});
