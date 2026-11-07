import type { Response } from 'express';
import { RefreshTokenCookie } from './refresh-token-cookie.service.js';

const TOKEN = 'refresh-token-value';
const NOW = new Date('2026-03-01T12:00:00.000Z');
/** NOW plus 30 days and 400 ms: rounds to exactly 30 days of whole seconds. */
const SESSION_END = new Date('2026-03-31T12:00:00.400Z');
const THIRTY_DAYS_MS = 2_592_000_000;
const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: '/api/v1/auth',
};

describe('RefreshTokenCookie', () => {
  let cookie: RefreshTokenCookie;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    cookie = new RefreshTokenCookie();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('read', () => {
    it('returns the refresh token from the parsed cookies', () => {
      const token = cookie.read({ cookies: { refresh_token: TOKEN } });

      expect(token).toBe(TOKEN);
    });

    it('returns undefined when the cookie is absent', () => {
      const token = cookie.read({ cookies: {} });

      expect(token).toBeUndefined();
    });

    it('returns undefined when the cookie is empty', () => {
      const token = cookie.read({ cookies: { refresh_token: '' } });

      expect(token).toBeUndefined();
    });
  });

  describe('write', () => {
    it('sets an HttpOnly, Secure, SameSite=Strict cookie on the auth path for the seconds left', () => {
      const response = { cookie: vi.fn<Response['cookie']>() };

      cookie.write(response, TOKEN, SESSION_END);

      expect(response.cookie).toHaveBeenCalledWith('refresh_token', TOKEN, {
        ...COOKIE_OPTIONS,
        maxAge: THIRTY_DAYS_MS,
      });
    });

    it('uses a zero lifetime when the session already ended', () => {
      const response = { cookie: vi.fn<Response['cookie']>() };

      cookie.write(response, TOKEN, new Date('2026-02-01T00:00:00.000Z'));

      expect(response.cookie).toHaveBeenCalledWith(
        'refresh_token',
        TOKEN,
        expect.objectContaining({ maxAge: 0 }),
      );
    });
  });

  describe('clear', () => {
    it('clears the cookie with the same path and flags it was set with', () => {
      const response = { clearCookie: vi.fn<Response['clearCookie']>() };

      cookie.clear(response);

      expect(response.clearCookie).toHaveBeenCalledWith(
        'refresh_token',
        COOKIE_OPTIONS,
      );
    });
  });
});
