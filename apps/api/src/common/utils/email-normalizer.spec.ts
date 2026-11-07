import { EmailNormalizer } from './email-normalizer.js';

describe('EmailNormalizer.normalize', () => {
  const normalizer = new EmailNormalizer();

  it('trims surrounding whitespace and lowercases the email', () => {
    const normalized = normalizer.normalize('  Jane.Doe@Example.COM \t');

    expect(normalized).toBe('jane.doe@example.com');
  });

  it('returns an already normalized email unchanged', () => {
    const normalized = normalizer.normalize('jane.doe@example.com');

    expect(normalized).toBe('jane.doe@example.com');
  });
});
