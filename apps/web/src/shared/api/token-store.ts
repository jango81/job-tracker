let accessToken: string | null = null;

/**
 * The access token, kept in memory only. It is never written to localStorage,
 * sessionStorage or a cookie, and never logged.
 */
export function getAccessToken(): string | null {
  return accessToken;
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
}
