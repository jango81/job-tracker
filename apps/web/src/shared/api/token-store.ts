let accessToken: string | null = null;

/**
 * Counts the token sessions in this tab. `endTokenSession` moves it on, so a refresh that started
 * in an earlier session can tell that its answer belongs to a session that has already ended.
 */
let sessionEpoch = 0;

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

/** The current token session. Internal to `shared/api`: other layers use `endTokenSession`. */
export function getSessionEpoch(): number {
  return sessionEpoch;
}

/** Forgets the token and starts a new token session, so a late refresh answer cannot restore it. */
export function endTokenSession(): void {
  accessToken = null;
  sessionEpoch += 1;
}
