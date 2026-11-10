import { afterEach, describe, expect, it } from 'vitest';
import { getAccessToken, setAccessToken } from './token-store';

afterEach(() => {
  setAccessToken(null);
});

describe('token store', () => {
  it('has no token before one is set', () => {
    expect(getAccessToken()).toBeNull();
  });

  it('returns the token that was set', () => {
    setAccessToken('access-token-1');

    expect(getAccessToken()).toBe('access-token-1');
  });

  it('replaces the stored token when a new one is set', () => {
    setAccessToken('access-token-1');

    setAccessToken('access-token-2');

    expect(getAccessToken()).toBe('access-token-2');
  });

  it('forgets the token when it is set to null', () => {
    setAccessToken('access-token-1');

    setAccessToken(null);

    expect(getAccessToken()).toBeNull();
  });
});
