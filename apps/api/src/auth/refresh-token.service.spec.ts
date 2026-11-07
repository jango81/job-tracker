import { RefreshTokenService } from './refresh-token.service.js';

const TOKEN = 'test';
/** SHA-256 of "test" as lowercase hex. */
const TOKEN_HASH =
  '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08';
const OTHER_TOKEN = 'other-token';
const BASE64URL_43_CHARS = /^[A-Za-z0-9_-]{43}$/;

describe('RefreshTokenService', () => {
  let service: RefreshTokenService;

  beforeEach(() => {
    service = new RefreshTokenService();
  });

  describe('generate', () => {
    it('returns 32 bytes as 43 base64url characters without padding', () => {
      const token = service.generate();

      expect(token).toMatch(BASE64URL_43_CHARS);
    });

    it('returns a different token on every call', () => {
      const first = service.generate();

      const second = service.generate();

      expect(second).not.toBe(first);
    });
  });

  describe('hash', () => {
    it('returns the SHA-256 digest as 64 lowercase hex characters', () => {
      const hash = service.hash(TOKEN);

      expect(hash).toBe(TOKEN_HASH);
    });
  });

  describe('matches', () => {
    it('returns true for the token behind the stored hash', () => {
      const matches = service.matches(TOKEN, TOKEN_HASH);

      expect(matches).toBe(true);
    });

    it('returns false for another token', () => {
      const matches = service.matches(OTHER_TOKEN, TOKEN_HASH);

      expect(matches).toBe(false);
    });

    it('returns false instead of throwing for a hash of a different length', () => {
      const matches = service.matches(TOKEN, TOKEN_HASH.slice(0, 32));

      expect(matches).toBe(false);
    });
  });
});
