import { describe, expect, it } from 'vitest';
import { formatWebLinkText, parseWebLink } from './web-link';

/** The parsed link; fails the test when the value is not an accepted link. */
function linkOf(value: string): URL {
  const url = parseWebLink(value);
  if (url === null) {
    throw new Error(`expected an accepted link: ${value}`);
  }
  return url;
}

describe('parseWebLink', () => {
  it.each(['https://careers.example.com/jobs/1042', 'http://example.com'])(
    'accepts the http or https link %s',
    (value) => {
      expect(linkOf(value).href).toBe(new URL(value).href);
    },
  );

  it.each([
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    '   javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'mailto:recruiter@example.com',
    'ftp://files.example.com/cv.pdf',
    '/jobs/1042',
    'careers.example.com/jobs/1042',
    'not a link',
    '',
    'https://user@example.com/jobs/1042',
    'https://user:secret@example.com/jobs/1042',
    'https://:secret@example.com/jobs/1042',
  ])('rejects %j', (value) => {
    expect(parseWebLink(value)).toBeNull();
  });
});

describe('formatWebLinkText', () => {
  it('drops the scheme and a lone slash', () => {
    expect(formatWebLinkText(linkOf('https://example.com/'))).toBe(
      'example.com',
    );
  });

  it('keeps the path, the query and the hash', () => {
    expect(
      formatWebLinkText(linkOf('https://example.com/jobs/1042?ref=mail#apply')),
    ).toBe('example.com/jobs/1042?ref=mail#apply');
  });

  it('shows an internationalised host as its punycode form', () => {
    expect(formatWebLinkText(linkOf('https://bücher.example/jobs'))).toBe(
      'xn--bcher-kva.example/jobs',
    );
  });
});
