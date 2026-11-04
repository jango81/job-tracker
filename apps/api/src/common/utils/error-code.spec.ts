import { errorCodeOf, UNKNOWN_ERROR_CODE } from './error-code.js';

describe('errorCodeOf', () => {
  it('returns the string code of an error', () => {
    const error = Object.assign(new Error('connect ECONNREFUSED'), {
      code: 'ECONNREFUSED',
    });

    expect(errorCodeOf(error)).toBe('ECONNREFUSED');
  });

  it('returns UNKNOWN for an error without a code', () => {
    expect(errorCodeOf(new Error('operation timed out'))).toBe(
      UNKNOWN_ERROR_CODE,
    );
  });

  it('returns UNKNOWN for a non-string code', () => {
    expect(errorCodeOf({ code: 42 })).toBe(UNKNOWN_ERROR_CODE);
  });

  it('returns UNKNOWN for a non-object value', () => {
    expect(errorCodeOf('boom')).toBe(UNKNOWN_ERROR_CODE);
  });
});
