import { PageDecoder } from './page-decoder.js';

const TEXT = 'Työpaikka';
const UTF8 = Buffer.from(TEXT);
const LATIN1 = Buffer.from(TEXT, 'latin1');

function withMeta(meta: string): Buffer {
  return Buffer.concat([Buffer.from(meta), LATIN1]);
}

describe('PageDecoder.decode', () => {
  const decoder = new PageDecoder();

  it('reads UTF-8 when nothing names the encoding', () => {
    expect(decoder.decode(UTF8, undefined)).toBe(TEXT);
  });

  it.each([
    'text/html; charset=iso-8859-1',
    'text/html;CHARSET="windows-1252"',
    "text/html; charset = 'latin1' ; x=y",
  ])('uses the encoding of the header "%s"', (contentType) => {
    expect(decoder.decode(LATIN1, contentType)).toBe(TEXT);
  });

  it.each([
    '<meta charset="iso-8859-1">',
    '<META CharSet = windows-1252 />',
    '<meta http-equiv="Content-Type" content="text/html; charset=iso-8859-1">',
  ])('uses the encoding of %s', (meta) => {
    expect(decoder.decode(withMeta(meta), 'text/html')).toBe(meta + TEXT);
  });

  it('prefers the header to the meta element', () => {
    const body = Buffer.concat([Buffer.from('<meta charset="latin1">'), UTF8]);

    expect(decoder.decode(body, 'text/html; charset=utf-8')).toBe(
      `<meta charset="latin1">${TEXT}`,
    );
  });

  it.each([
    { name: 'UTF-8', bytes: [0xef, 0xbb, 0xbf], body: UTF8 },
    {
      name: 'UTF-16LE',
      bytes: [0xff, 0xfe],
      body: Buffer.from(TEXT, 'utf16le'),
    },
    {
      name: 'UTF-16BE',
      bytes: [0xfe, 0xff],
      body: Buffer.from(TEXT, 'utf16le').swap16(),
    },
  ])(
    'prefers the $name byte order mark to the header and removes it',
    ({ bytes, body }) => {
      expect(
        decoder.decode(
          Buffer.concat([Buffer.from(bytes), body]),
          'text/html; charset=iso-8859-1',
        ),
      ).toBe(TEXT);
    },
  );

  it('falls back to UTF-8 for an unknown encoding', () => {
    expect(decoder.decode(UTF8, 'text/html; charset=klingon')).toBe(TEXT);
  });

  it.each([
    '<!-- <meta charset="iso-8859-1"> -->',
    '<meta charset="utf-16">',
    `${' '.repeat(1024)}<meta charset="iso-8859-1">`,
  ])('ignores the misleading declaration %s', (prefix) => {
    const body = Buffer.concat([Buffer.from(prefix), UTF8]);

    expect(decoder.decode(body, undefined)).toBe(prefix + TEXT);
  });

  it('replaces invalid bytes', () => {
    expect(decoder.decode(Buffer.from([0x61, 0xff]), undefined)).toBe(
      'a\uFFFD',
    );
  });
});
