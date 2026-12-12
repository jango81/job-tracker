import { describe, expect, it, vi } from 'vitest';
import { logger } from '@/shared/lib';
import { buildAccessToken, TEST_USER_ID } from '../../../test/access-token';
import { ContractError } from './contract-error';
import { tokenSubject } from './token-subject';

const ENDPOINT = 'POST /auth/refresh';

/** A JWT-shaped token with any payload, encoded as base64url without padding. */
function tokenWithPayload(payload: unknown): string {
  const encode = (value: unknown): string =>
    btoa(JSON.stringify(value))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  return `${encode({ alg: 'HS256' })}.${encode(payload)}.signature`;
}

describe('tokenSubject', () => {
  it('returns the user id in the sub claim', () => {
    expect(tokenSubject(buildAccessToken('any'), ENDPOINT)).toBe(TEST_USER_ID);
  });

  it('decodes a base64url payload that needs - and _ and has no padding', () => {
    // '>>>?' encodes to 'Pj4-Pw' in base64url, so the payload uses both the alphabet and no padding.
    const token = tokenWithPayload({ sub: TEST_USER_ID, note: '>>>?~~~' });

    expect(token.split('.')[1]).toMatch(/[-_]/);
    expect(tokenSubject(token, ENDPOINT)).toBe(TEST_USER_ID);
  });

  it.each([
    ['a token that is not a JWT', 'opaque-token'],
    ['a payload that is not JSON', 'header.bm90IGpzb24.signature'],
    ['a payload without sub', tokenWithPayload({ sid: 'session' })],
    ['a sub that is not a user id', tokenWithPayload({ sub: 'jane' })],
  ])(
    'throws a contract error for %s, and logs neither the token nor the payload',
    (_label, token) => {
      const logError = vi.spyOn(logger, 'error').mockImplementation(() => {});

      const error = ((): unknown => {
        try {
          tokenSubject(token, ENDPOINT);
        } catch (thrown: unknown) {
          return thrown;
        }
        return undefined;
      })();

      expect(error).toBeInstanceOf(ContractError);
      expect(error).toMatchObject({
        endpoint: 'POST /auth/refresh access token',
      });
      const logged = JSON.stringify(logError.mock.calls);
      expect(logged).not.toContain(token);
      expect(logged).not.toContain('jane');
    },
  );
});
