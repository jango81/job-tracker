import { afterEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/shared/lib';
import { ContractError } from './contract-error';
import {
  endTokenSession,
  getAccessToken,
  getSessionEpoch,
  setAccessToken,
  startTokenSession,
} from './token-store';
import { buildAccessToken } from '../../../test/access-token';

const SIGNED_IN_TOKEN = buildAccessToken('signed-in-token');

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

  it('clears the token when the token session ends', () => {
    setAccessToken('access-token-1');

    endTokenSession();

    expect(getAccessToken()).toBeNull();
  });

  it('starts a new token session when the old one ends', () => {
    const before = getSessionEpoch();

    endTokenSession();

    expect(getSessionEpoch()).not.toBe(before);
  });
});

describe('startTokenSession', () => {
  it('stores the token of a sign-in and starts a new token session', () => {
    const before = getSessionEpoch();

    startTokenSession(SIGNED_IN_TOKEN);

    expect(getAccessToken()).toBe(SIGNED_IN_TOKEN);
    expect(getSessionEpoch()).not.toBe(before);
  });

  it('refuses a token that is not a JWT with a user id, and changes nothing', () => {
    const logError = vi.spyOn(logger, 'error').mockImplementation(() => {});
    setAccessToken('earlier-token');
    const before = getSessionEpoch();

    expect(() => {
      startTokenSession('opaque-token');
    }).toThrow(ContractError);

    expect(getAccessToken()).toBe('earlier-token');
    expect(getSessionEpoch()).toBe(before);
    expect(logError).toHaveBeenCalledTimes(1);
  });
});
