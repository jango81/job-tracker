import { RateLimitedException } from './rate-limited.exception.js';

describe('RateLimitedException', () => {
  it('keeps a whole number of seconds unchanged', () => {
    const exception = new RateLimitedException(42);

    expect(exception.retryAfterSeconds).toBe(42);
  });

  it('rounds fractional seconds up', () => {
    const exception = new RateLimitedException(2.1);

    expect(exception.retryAfterSeconds).toBe(3);
  });

  it.each([0, -5])('raises %s seconds to the minimum of 1', (seconds) => {
    const exception = new RateLimitedException(seconds);

    expect(exception.retryAfterSeconds).toBe(1);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY])(
    'uses 1 second for the non-finite value %s',
    (seconds) => {
      const exception = new RateLimitedException(seconds);

      expect(exception.retryAfterSeconds).toBe(1);
    },
  );
});
