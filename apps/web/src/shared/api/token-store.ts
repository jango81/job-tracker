import { tokenSubject } from './token-subject';

let accessToken: string | null = null;

/**
 * The user the current token session belongs to (the `sub` of its token). Set by a sign-in, or by
 * the first refresh of a session restored on page load. A refresh that returns a token for anyone
 * else is refused, so a tab never switches users silently.
 */
let sessionSubject: string | null = null;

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

/**
 * The current token session. A query hook compares it with the one it mounted in, so a page that
 * is still mounted after its session ended does not load data again.
 */
export function getSessionEpoch(): number {
  return sessionEpoch;
}

/** Forgets the token and starts a new token session, so a late refresh answer cannot restore it. */
export function endTokenSession(): void {
  accessToken = null;
  sessionSubject = null;
  sessionEpoch += 1;
  logoutInProgress = false;
}

/**
 * Starts a token session with the token of a sign-in. It ends the session before it, so requests
 * and answers of an earlier session (anonymous or signed in as someone else) are refused.
 * It deliberately leaves the logout gate alone: a logout that is running keeps refreshes refused.
 *
 * The token's user is read first: a token that is not a valid JWT throws a `ContractError` and
 * changes nothing.
 */
export function startTokenSession(token: string): void {
  const subject = tokenSubject(token, 'sign-in');
  accessToken = token;
  sessionSubject = subject;
  sessionEpoch += 1;
}

/** The user of the current token session, or null before it is known. Internal to `shared/api`. */
export function getSessionSubject(): string | null {
  return sessionSubject;
}

/**
 * Ties a token session restored on page load to the user of its first refreshed token. Internal
 * to `shared/api`: only the refresh calls it, and only while the subject is still unknown.
 */
export function adoptSessionSubject(subject: string): void {
  sessionSubject = subject;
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
