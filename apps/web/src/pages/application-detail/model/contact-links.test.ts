import { describe, expect, it } from 'vitest';
import { mailtoHref, telHref } from './contact-links';

describe('mailtoHref', () => {
  it('keeps a plain address as it is', () => {
    expect(mailtoHref('jane.recruiter@example.com')).toBe(
      'mailto:jane.recruiter@example.com',
    );
  });

  it('encodes ? and & in the address, so they cannot add a parameter to the link', () => {
    expect(mailtoHref('jane?subject=x&cc=y@example.com')).toBe(
      'mailto:jane%3Fsubject%3Dx%26cc%3Dy@example.com',
    );
  });
});

describe('telHref', () => {
  it('keeps the digits and a leading plus', () => {
    expect(telHref('+358 40 123-45 67')).toBe('tel:+358401234567');
  });

  it('drops the brackets, dots and hyphens, and a plus that is not leading', () => {
    expect(telHref('(040) 123.45')).toBe('tel:04012345');
    expect(telHref('040+123')).toBe('tel:040123');
  });

  it('keeps a leading plus after spaces', () => {
    expect(telHref('  +44 20 7946 0000')).toBe('tel:+442079460000');
  });

  it('returns null when the text has no digit, so no empty link is made', () => {
    expect(telHref('+ - ()')).toBeNull();
  });
});
