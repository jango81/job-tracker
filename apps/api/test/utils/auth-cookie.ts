import type { Response } from 'supertest';
import { REFRESH_TOKEN_COOKIE } from '@/common/constants.js';

/** One `Set-Cookie` entry: its value and attributes (names lowercased, flags as ''). */
export interface ParsedSetCookie {
  value: string;
  attributes: Map<string, string>;
}

/**
 * Finds the refresh token cookie in the `Set-Cookie` headers of a response. Tests send
 * cookies back by hand (see `refreshCookieHeader`) instead of using a cookie jar, so
 * every request states exactly which cookie it carries.
 *
 * @returns The parsed cookie, or `undefined` when the response sets none.
 */
export function readRefreshCookie(
  response: Response,
): ParsedSetCookie | undefined {
  const header: unknown = response.headers['set-cookie'];
  const entries = Array.isArray(header) ? header : [];
  const entry = entries
    .filter((value): value is string => typeof value === 'string')
    .find((value) => value.startsWith(`${REFRESH_TOKEN_COOKIE}=`));
  if (entry === undefined) {
    return undefined;
  }
  const [pair, ...attributeParts] = entry.split(';').map((part) => part.trim());
  const attributes = new Map(
    attributeParts.map((part) => {
      const separator = part.indexOf('=');
      return separator === -1
        ? [part.toLowerCase(), '']
        : [part.slice(0, separator).toLowerCase(), part.slice(separator + 1)];
    }),
  );
  return { value: pair.slice(REFRESH_TOKEN_COOKIE.length + 1), attributes };
}

/**
 * @param token - A refresh token.
 * @returns The `Cookie` request header that carries it.
 */
export function refreshCookieHeader(token: string): string {
  return `${REFRESH_TOKEN_COOKIE}=${token}`;
}
