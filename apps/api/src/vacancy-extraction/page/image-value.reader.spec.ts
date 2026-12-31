import { ImageValueReader } from './image-value.reader.js';

describe('ImageValueReader', () => {
  const values = new ImageValueReader();

  it.each([
    { label: 'trims a URL', value: ' /a.png ', expected: '/a.png' },
    { label: 'refuses a blank value', value: '  ', expected: null },
    { label: 'refuses a data URL', value: ' Data:x', expected: null },
    { label: 'refuses a number', value: 5, expected: null },
    { label: 'keeps a lone surrogate', value: '/\uD800', expected: '/\uD800' },
  ])('$label', ({ value, expected }) => {
    expect(values.readSource(value)).toBe(expected);
  });

  it('cuts a long label and returns null for a missing one', () => {
    expect(values.readLabel('a'.repeat(301))).toBe('a'.repeat(300));
    expect(values.readLabel()).toBeNull();
  });
});
