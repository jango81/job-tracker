import { Injectable } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import {
  API_PREFIX,
  API_VERSION,
  REFRESH_TOKEN_COOKIE,
} from '@/common/constants.js';
import { AUTH_ROUTE } from './auth.constants.js';

/** Milliseconds per second; cookie lifetimes are whole seconds. */
const MS_PER_SECOND = 1000;

/**
 * Reads, sets and clears the refresh token cookie.
 *
 * The cookie is `HttpOnly` (no JavaScript access), always `Secure`, `SameSite=Strict`
 * and scoped to `/api/v1/auth`, so browsers send it only to the auth endpoints and
 * never on cross-site requests. Together with JSON-only bodies this is the CSRF
 * protection; it requires the web app and the API to be same-site.
 */
@Injectable()
export class RefreshTokenCookie {
  private static readonly OPTIONS: CookieOptions = {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: `/${API_PREFIX}/v${API_VERSION}/${AUTH_ROUTE}`,
  };

  /**
   * @param request - Request with cookies parsed by `cookie-parser`.
   * @returns The refresh token, or `undefined` when the cookie is absent or empty.
   */
  read(request: Pick<Request, 'cookies'>): string | undefined {
    const cookies: unknown = request.cookies;
    if (typeof cookies !== 'object' || cookies === null) {
      return undefined;
    }
    const value: unknown = Reflect.get(cookies, REFRESH_TOKEN_COOKIE);
    return typeof value === 'string' && value.length > 0 ? value : undefined;
  }

  /**
   * Sets the cookie so that it expires together with its session.
   *
   * @param response - The response to set the cookie on.
   * @param token - The refresh token in plain form.
   * @param expiresAt - Absolute end of the session; `Max-Age` is the whole seconds left.
   */
  write(
    response: Pick<Response, 'cookie'>,
    token: string,
    expiresAt: Date,
  ): void {
    const secondsLeft = Math.max(
      0,
      Math.round((expiresAt.getTime() - Date.now()) / MS_PER_SECOND),
    );
    response.cookie(REFRESH_TOKEN_COOKIE, token, {
      ...RefreshTokenCookie.OPTIONS,
      maxAge: secondsLeft * MS_PER_SECOND,
    });
  }

  /**
   * Removes the cookie; it must use the same path and flags as when it was set.
   *
   * @param response - The response to clear the cookie on.
   */
  clear(response: Pick<Response, 'clearCookie'>): void {
    response.clearCookie(REFRESH_TOKEN_COOKIE, RefreshTokenCookie.OPTIONS);
  }
}
