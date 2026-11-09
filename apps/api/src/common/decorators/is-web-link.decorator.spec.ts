import { plainToInstance } from 'class-transformer';
import { DtoValidator } from '../../../test/utils/dto-validator.js';
import { IsWebLink } from './is-web-link.decorator.js';

/** Longest link the fixture accepts; small so boundary links stay readable. */
const LINK_MAX_LENGTH = 64;

/** Prefix that makes an otherwise valid https link exactly `length` characters long. */
const LINK_PREFIX = 'https://example.com/';

/** A valid https link of the given total length. */
const linkOfLength = (length: number): string =>
  LINK_PREFIX + 'a'.repeat(length - LINK_PREFIX.length);

class Fixture {
  @IsWebLink(LINK_MAX_LENGTH)
  link: string;
}

describe('IsWebLink', () => {
  const validator = new DtoValidator();

  const invalidProperties = (body: object) =>
    validator.invalidProperties(Fixture, body);

  it.each([
    'https://example.com/jobs?id=42#apply',
    'http://example.com/jobs',
    'https://example.com/apply?email=hr@example.com',
  ])('accepts the link %s', async (link) => {
    expect(await invalidProperties({ link })).toEqual([]);
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'ftp://files.example.com/cv.pdf',
    'example.com/jobs',
    'not a url',
    'https://user:pass@example.com',
    'https://linkedin.com@evil.com',
    'https://example.com/a\u0000b',
    'https://example.com/\u202Egnp.exe',
    'https://example.com/a\u2066b',
  ])('rejects the link %s', async (link) => {
    expect(await invalidProperties({ link })).toEqual(['link']);
  });

  it.each([null, undefined, 42])('rejects the value %s', async (link) => {
    expect(await invalidProperties({ link })).toEqual(['link']);
  });

  it('accepts a link of exactly the maximum length', async () => {
    const link = linkOfLength(LINK_MAX_LENGTH);

    expect(await invalidProperties({ link })).toEqual([]);
  });

  it('rejects a link longer than the maximum length', async () => {
    const link = linkOfLength(LINK_MAX_LENGTH + 1);

    expect(await invalidProperties({ link })).toEqual(['link']);
  });

  it('trims surrounding whitespace before validation', () => {
    const fixture = plainToInstance(Fixture, {
      link: '  https://example.com/jobs  ',
    });

    expect(fixture.link).toBe('https://example.com/jobs');
  });
});
