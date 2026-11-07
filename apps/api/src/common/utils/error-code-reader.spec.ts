import { ErrorCodeReader } from './error-code-reader.js';

describe('ErrorCodeReader.read', () => {
  const reader = new ErrorCodeReader();

  it('returns the string code of an error', () => {
    const error = Object.assign(new Error('connect ECONNREFUSED'), {
      code: 'ECONNREFUSED',
    });

    expect(reader.read(error)).toBe('ECONNREFUSED');
  });

  it('returns UNKNOWN for an error without a code', () => {
    expect(reader.read(new Error('operation timed out'))).toBe('UNKNOWN');
  });

  it('returns UNKNOWN for a non-string code', () => {
    expect(reader.read({ code: 42 })).toBe('UNKNOWN');
  });

  it.each([undefined, null, 'boom', 42])(
    'returns UNKNOWN for the non-object value %s',
    (value) => {
      expect(reader.read(value)).toBe('UNKNOWN');
    },
  );

  it('returns UNKNOWN when reading the code throws', () => {
    const error = new Error('x');
    Object.defineProperty(error, 'code', {
      get() {
        throw new Error('getter failed');
      },
    });

    expect(reader.read(error)).toBe('UNKNOWN');
  });
});
