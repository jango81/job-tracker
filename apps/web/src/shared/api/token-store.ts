let accessToken: string | null = null;

/**
 * Counts the token sessions in this tab. `endTokenSession` moves it on, so a refresh that started
 * in an earlier session can tell that its answer belongs to a session that has already ended.
 */
let sessionEpoch = 0;

/** True while a logout request runs. Refreshes are refused then, so the refresh cookie cannot rotate. */
let logoutInProgress = false;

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
  logoutInProgress = false;
}

/**
 * Starts a logout: until it ends, token refreshes are refused without a request. Call `endLogout`
 * when the logout fails; a successful logout ends the token session, which clears the flag.
 */
export function beginLogout(): void {
  logoutInProgress = true;
}

/** Lets refreshes run again after a logout that failed. */
export function endLogout(): void {
  logoutInProgress = false;
}

/** Internal to `shared/api`: the refresh checks it before it sends a request. */
export function isLogoutInProgress(): boolean {
  return logoutInProgress;
}
