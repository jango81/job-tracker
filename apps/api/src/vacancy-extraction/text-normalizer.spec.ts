import { TextNormalizer } from './text-normalizer.js';

describe('TextNormalizer.normalize', () => {
  const normalizer = new TextNormalizer();

  it.each([
    { value: '  Acme-Oy,  A/S! ', expected: 'acme oy a s' },
    { value: 'Päivä_Café', expected: 'paiva cafe' },
    { value: 'ООО «Ромашка»', expected: 'ооо ромашка' },
    { value: '---', expected: '' },
  ])('turns $value into $expected', ({ value, expected }) => {
    expect(normalizer.normalize(value)).toBe(expected);
  });
});
