import axios, {
  type AxiosError,
  type AxiosInstance,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import { z } from 'zod';
import { logger } from '@/shared/lib';
import { isApiRequest } from './api-base';
import { withCrossTabLock } from './cross-tab-lock';
import { parseResponse } from './parse-response';
import { ProblemDetailsError, retryAfterSeconds } from './problem-details';
import { SessionEndedError } from './session-ended-error';
import { notifySessionExpired } from './session-events';
import {
  adoptSessionSubject,
  getAccessToken,
  getSessionEpoch,
  getSessionSubject,
  isLogoutInProgress,
  setAccessToken,
} from './token-store';
import { tokenSubject } from './token-subject';

declare module 'axios' {
  interface AxiosRequestConfig {
    /** Set once a 401 has been retried, so a request is never retried twice. */
    authRetried?: boolean;
  }
}

/** Mirrors `apps/api/src/auth/dto/access-token-response.dto.ts`. */
export const accessTokenResponseSchema = z.object({
  accessToken: z.string(),
  tokenType: z.literal('Bearer'),
  expiresIn: z.number().int().nonnegative(),
});

const REFRESH_PATH = '/auth/refresh';

/** The Web Lock that serializes refreshes (and logouts) across the tabs of this origin. */
export const REFRESH_LOCK_NAME = 'job-tracker:auth-refresh';

/**
 * Runs `task` under the cross-tab refresh lock. Sign-in and sign-up send their request this way:
 * the answer replaces the refresh cookie, which must not happen while another tab's refresh or
 * logout is on its way with the cookie it read.
 */
export function withRefreshLock<T>(task: () => Promise<T>): Promise<T> {
  return withCrossTabLock(REFRESH_LOCK_NAME, task);
}

/**
 * Runs the logout request under the cross-tab refresh lock, so no other tab can rotate the refresh
 * cookie while it runs and the logout sends the newest cookie. Call it after `beginLogout`.
 *
 * The wait for the lock can be long. If the logout gate was lowered meanwhile, the session already
 * ended (for example another tab signed in as someone else): the cookie may now belong to another
 * user, so nothing is sent and it rejects with `SessionEndedError`.
 */
export function withLogoutLock<T>(task: () => Promise<T>): Promise<T> {
  return withCrossTabLock(REFRESH_LOCK_NAME, async () => {
    if (!isLogoutInProgress()) {
      throw new SessionEndedError();
    }
    return task();
  });
}

/** How long refreshes stay off after a transient failure, when the server gives no `Retry-After`. */
const DEFAULT_COOLDOWN_MS = 5_000;

/** The longest cooldown a server can ask for with `retryAfterSeconds`, in seconds. */
const MAX_RETRY_AFTER_SECONDS = 60;

/**
 * The credential endpoints. A 401 from one of them is a real answer (wrong password, a refused
 * refresh, a taken email), not an expired access token, so it never triggers a refresh.
 * `GET /auth/me` is not listed: it is a bearer-protected resource and refreshes like any other.
 */
const CREDENTIAL_PATHS: readonly string[] = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
];

export interface AuthRefreshOptions {
  /** Milliseconds since the epoch. Tests pass a fixed or moving clock; the app uses `Date.now`. */
  now?: () => number;
}

interface Cooldown {
  /** Refreshes are not attempted before this time. */
  until: number;
  /** The failure that started the cooldown. Callers during the cooldown receive it again. */
  error: Error;
  /** The token session the failure belonged to. A new session starts without this cooldown. */
  epoch: number;
  /** True after a 429: the user must wait, so an explicit retry does not skip it. */
  rateLimited: boolean;
}

/** A cooldown that is active now, as the session screen shows it. */
export interface RefreshCooldown {
  /** Milliseconds since the epoch when refreshes are allowed again. */
  until: number;
  rateLimited: boolean;
}

/**
 * Builds the token refresh and the 401 retry for one axios instance. A factory, not a module
 * singleton, so `client.ts` can call it and pass its own instance without an import cycle.
 */
export function createAuthRefresh(
  client: AxiosInstance,
  { now = () => Date.now() }: AuthRefreshOptions = {},
): {
  refreshAccessToken: () => Promise<string>;
  handleUnauthorized: (error: unknown) => Promise<AxiosResponse>;
  whenRefreshSettled: () => Promise<void>;
  refreshCooldown: () => RefreshCooldown | null;
  clearTransientCooldown: () => void;
} {
  // Shared by every caller of the same token session that needs a new token while one refresh is
  // running: the refresh token rotates, so a second refresh with the old cookie would fail and end
  // the session. A refresh from an ended session is never shared with a newer one.
  let inFlight: { epoch: number; promise: Promise<string> } | null = null;
  // Every refresh that has not settled yet, including one whose session already ended: its request
  // may still rotate the refresh cookie, so logout waits for all of them.
  const pendingRefreshes = new Set<Promise<string>>();
  // Set after a transient refresh failure (network, 429, 503, a contract break). While it is
  // active no refresh request is sent, so a burst of 401s cannot hammer a failing server.
  let cooldown: Cooldown | null = null;

  /**
   * Resolves with a new access token. During a cooldown it rejects with the failure that started
   * it, without a network call. Callers that need a token again later can retry then.
   */
  async function refreshAccessToken(): Promise<string> {
    // Refreshes are refused while a logout runs. The server ends the session after one rotation of
    // the refresh cookie, but not after two, so the gate must stop the cookie from rotating. See
    // `beginLogout` in `token-store.ts`.
    if (isLogoutInProgress()) {
      throw new SessionEndedError();
    }
    const activeCooldown = currentCooldown();
    if (activeCooldown !== null) {
      throw activeCooldown.error;
    }
    if (inFlight !== null && inFlight.epoch === getSessionEpoch()) {
      return inFlight.promise;
    }
    const epoch = getSessionEpoch();
    const promise = requestNewAccessToken(epoch);
    const current = { epoch, promise };
    inFlight = current;
    pendingRefreshes.add(promise);
    const settle = (): void => {
      pendingRefreshes.delete(promise);
      if (inFlight === current) {
        inFlight = null;
      }
    };
    promise.then(settle, settle);
    return promise;
  }

  /**
   * Resolves once every refresh that is running now has settled, whether it succeeded or failed.
   * Never rejects. Resolves at once when none is running.
   */
  async function whenRefreshSettled(): Promise<void> {
    await Promise.allSettled([...pendingRefreshes]);
  }

  /** The cooldown of the current token session that is still running, or null. */
  function currentCooldown(): Cooldown | null {
    if (cooldown === null) {
      return null;
    }
    if (cooldown.epoch !== getSessionEpoch() || now() >= cooldown.until) {
      return null;
    }
    return cooldown;
  }

  function refreshCooldown(): RefreshCooldown | null {
    const active = currentCooldown();
    if (active === null) {
      return null;
    }
    return { until: active.until, rateLimited: active.rateLimited };
  }

  /** Lets an explicit retry skip a short transient cooldown. A rate limit is never skipped. */
  function clearTransientCooldown(): void {
    if (cooldown !== null && !cooldown.rateLimited) {
      cooldown = null;
    }
  }

  /**
   * `epoch` is the token session the request was made for. If the session ended before the answer
   * arrived, the answer is discarded: it must not store a token, end a session that is already
   * over, or start a cooldown.
   */
  async function requestNewAccessToken(epoch: number): Promise<string> {
    let newToken: string;
    let newSubject: string;
    try {
      // The refresh cookie is shared by every tab and rotates on each refresh. Two tabs that send
      // it at the same moment race: the server accepts one and refuses the other, which would end
      // that tab's session. The lock makes them take turns; the browser reads the cookie when the
      // request is sent, so the tab that waited sends the cookie the other tab just received.
      const response = await withCrossTabLock(REFRESH_LOCK_NAME, async () => {
        // The wait may be long: re-check that this refresh is still wanted before rotating.
        if (isLogoutInProgress() || sessionEndedSince(epoch)) {
          throw new SessionEndedError();
        }
        // No AbortSignal: the refresh is shared by several callers, so one caller's cancel must
        // not abort it for the others.
        return client.post(REFRESH_PATH);
      });
      newToken = parseResponse(
        accessTokenResponseSchema,
        response.data,
        'POST /auth/refresh',
      ).accessToken;
      // A token that is not a JWT with a user id is a contract break like any other.
      newSubject = tokenSubject(newToken, 'POST /auth/refresh');
    } catch (error: unknown) {
      if (error instanceof SessionEndedError || sessionEndedSince(epoch)) {
        throw new SessionEndedError();
      }
      if (isRefusedRefresh(error)) {
        // The session is over: no cooldown, the next call gets the server's answer.
        setAccessToken(null);
        cooldown = null;
      } else {
        cooldown = {
          until: now() + cooldownMs(error, now()),
          error: toError(error),
          epoch,
          rateLimited: isRateLimited(error),
        };
      }
      throw error;
    }
    if (sessionEndedSince(epoch)) {
      throw new SessionEndedError();
    }
    acceptRefreshedToken(newToken, newSubject);
    return newToken;
  }

  /**
   * Stores a refreshed token, but only for the user this token session belongs to. The refresh
   * cookie is shared by every tab, so after a sign-in as someone else in another tab, this tab's
   * refresh gets that user's token. Storing it would show one user's data with another user's
   * token; the session ends instead, and no other check of the epoch can catch this case.
   */
  function acceptRefreshedToken(token: string, subject: string): void {
    const sessionSubject = getSessionSubject();
    if (sessionSubject !== null && sessionSubject !== subject) {
      setAccessToken(null);
      cooldown = null;
      // No ids: which users were involved is not needed to see that it happened.
      logger.warn('refreshed token belongs to another user, session ended', {
        endpoint: 'POST /auth/refresh',
      });
      notifySessionExpired();
      throw new SessionEndedError();
    }
    // A session restored on page load learns its user from its first refresh.
    adoptSessionSubject(subject);
    setAccessToken(token);
    cooldown = null;
  }

  async function handleUnauthorized(error: unknown): Promise<AxiosResponse> {
    if (!isRetryableUnauthorized(error)) {
      throw error;
    }
    const config = error.config;
    // The caller has given up on this request: a refresh would be wasted work.
    if (config.signal?.aborted === true) {
      throw error;
    }
    config.authRetried = true;

    // Another request already refreshed the token after this one was sent: retry with the new
    // token instead of refreshing again.
    if (currentBearer() !== sentBearer(config)) {
      return retry(config);
    }

    try {
      // During a cooldown this rejects with the failure that started it, without a network call.
      // It is not a refused refresh, so the request fails with that error, not with its 401.
      await refreshAccessToken();
    } catch (refreshError: unknown) {
      if (isRefusedRefresh(refreshError)) {
        notifySessionExpired();
        // The original error, so the caller sees its own 401 as a ProblemDetailsError.
        throw error;
      }
      throw refreshError;
    }
    return retry(config);
  }

  function retry(config: InternalAxiosRequestConfig): Promise<AxiosResponse> {
    // A retry belongs to the token session of the request it repeats. If that session has ended, the
    // request must not be sent again with the token of the new one.
    if (config.sessionEpoch !== getSessionEpoch()) {
      throw new SessionEndedError();
    }
    // The request interceptor sets the Authorization header again when a token is in memory.
    // Removing the old one keeps a stale bearer from being sent when no token is left.
    config.headers.delete('Authorization');
    return client(config);
  }

  return {
    refreshAccessToken,
    handleUnauthorized,
    whenRefreshSettled,
    refreshCooldown,
    clearTransientCooldown,
  };
}

/** A 429 counts as a rate limit, with a problem body or as plain text with a Retry-After header. */
function isRateLimited(error: unknown): boolean {
  if (error instanceof ProblemDetailsError) {
    return error.status === 429;
  }
  return axios.isAxiosError(error) && error.response?.status === 429;
}

/** True once the token session that a refresh was started for has ended. */
function sessionEndedSince(epoch: number): boolean {
  return getSessionEpoch() !== epoch;
}

/**
 * Only a 401 of a real, non-cancelled request to our API that was not retried yet, and that is
 * not a credential endpoint, may trigger a refresh.
 */
function isRetryableUnauthorized(
  error: unknown,
): error is AxiosError & { config: InternalAxiosRequestConfig } {
  return (
    axios.isAxiosError(error) &&
    !axios.isCancel(error) &&
    error.config !== undefined &&
    error.response?.status === 401 &&
    error.config.authRetried !== true &&
    isApiRequest(error.config) &&
    !isCredentialPath(error.config.url)
  );
}

/**
 * True for the credential endpoints, whatever form the URL has: relative or with a leading
 * slash, with a query or a hash, with a trailing slash. `/authors` is not one of them.
 */
function isCredentialPath(url: string | undefined): boolean {
  const withoutQuery = (url ?? '').split(/[?#]/)[0] ?? '';
  const path = withoutQuery.replace(/^\/+/, '/').replace(/\/+$/, '');
  const withSlash = path.startsWith('/') ? path : `/${path}`;
  return CREDENTIAL_PATHS.includes(withSlash);
}

/** The server refused the refresh cookie: the session is over. */
function isRefusedRefresh(error: unknown): boolean {
  if (error instanceof ProblemDetailsError) {
    return error.status === 401;
  }
  return axios.isAxiosError(error) && error.response?.status === 401;
}

/**
 * How long to stay off refreshes after this failure. A 429 waits for its `retryAfterSeconds`, or
 * for the `Retry-After` header when the answer is plain text. Either wait is capped at
 * `MAX_RETRY_AFTER_SECONDS`, so a huge value cannot lock the session. Any other failure gets a
 * fixed short cooldown.
 */
function cooldownMs(error: unknown, nowMs: number): number {
  if (
    error instanceof ProblemDetailsError &&
    error.status === 429 &&
    error.problem.retryAfterSeconds !== undefined
  ) {
    return cappedMs(error.problem.retryAfterSeconds);
  }
  if (axios.isAxiosError(error) && error.response?.status === 429) {
    const seconds = retryAfterSeconds(
      error.response.headers['retry-after'],
      nowMs,
    );
    if (seconds !== undefined) {
      return cappedMs(seconds);
    }
  }
  return DEFAULT_COOLDOWN_MS;
}

function cappedMs(seconds: number): number {
  return Math.min(seconds, MAX_RETRY_AFTER_SECONDS) * 1000;
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error('Token refresh failed.');
}

function currentBearer(): string | null {
  const token = getAccessToken();
  return token === null ? null : `Bearer ${token}`;
}

function sentBearer(config: InternalAxiosRequestConfig): string | null {
  const header = config.headers.get('Authorization');
  return typeof header === 'string' ? header : null;
}
