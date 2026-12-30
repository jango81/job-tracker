import { describe, expect, it } from 'vitest';
import { logoUrlSchema } from './logo-url.schema';

describe('logoUrlSchema', () => {
  it.each([
    'https://storage.example.com/company-logos/5f0c.webp',
    'http://localhost:9000/company-logos/5f0c.webp',
  ])('keeps the http or https address %s', (value) => {
    expect(logoUrlSchema.parse(value)).toBe(value);
  });

  it('keeps null as no logo', () => {
    expect(logoUrlSchema.parse(null)).toBeNull();
  });

  it('reads a missing value as no logo, because old API versions omit the field', () => {
    expect(logoUrlSchema.parse(undefined)).toBeNull();
  });

  it.each([
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    'data:image/svg+xml,<svg onload=alert(1)>',
    'ftp://storage.example.com/5f0c.webp',
    'storage.example.com/5f0c.webp',
    '/company-logos/5f0c.webp',
    'not a url',
    '',
    'https://user:secret@storage.example.com/5f0c.webp',
  ])('reads %j as no logo instead of failing', (value) => {
    expect(logoUrlSchema.parse(value)).toBeNull();
  });

  it.each([42, true, { url: 'https://storage.example.com/a.webp' }])(
    'reads the value %j, which is not a string, as no logo',
    (value) => {
      expect(logoUrlSchema.parse(value)).toBeNull();
    },
  );
});
