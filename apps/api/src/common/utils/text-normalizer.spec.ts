import { TextNormalizer } from './text-normalizer.js';

describe('TextNormalizer.normalize', () => {
  const normalizer = new TextNormalizer();

  it('lowercases the text and trims surrounding spaces', () => {
    const normalized = normalizer.normalize('  ACME Oy  ');

    expect(normalized).toBe('acme oy');
  });

  it('removes diacritics so that the plain form matches', () => {
    const normalized = normalizer.normalize('Ōura Ärende');

    expect(normalized).toBe('oura arende');
  });

  it('collapses punctuation, symbols and runs of spaces into one space', () => {
    const normalized = normalizer.normalize('Acme-  Oy, Helsinki & Co.');

    expect(normalized).toBe('acme oy helsinki co');
  });

  it('returns an empty string when only separators are left', () => {
    const normalized = normalizer.normalize(' - , . ');

    expect(normalized).toBe('');
  });
});
