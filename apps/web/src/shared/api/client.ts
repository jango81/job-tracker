import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { API_BASE_URL, isApiRequest } from './api-base';
import { createAuthRefresh } from './auth-refresh';
import { toProblemDetailsError } from './problem-details';
import { SessionEndedError } from './session-ended-error';
import { getAccessToken, getSessionEpoch } from './token-store';

declare module 'axios' {
  interface AxiosRequestConfig {
    /** The token session the request was sent in. An answer from an ended session is refused. */
    sessionEpoch?: number;
  }
}

/**
 * How long a request may wait for its answer before it fails. A timeout fails like an unreachable
 * server (an `AxiosError` with no response, see `isNetworkFailure`), so it shows the generic
 * connection error. It also bounds how long a refresh holds the cross-tab refresh lock.
 */
const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;

/**
 * The single HTTP client of the app. Nothing outside `shared/api` imports `axios` or calls `fetch`.
 *
 * Every request function takes `signal?: AbortSignal` and passes it on as
 * `api.get(url, { signal })`. Query hooks pass TanStack Query's signal through:
 * `queryFn: ({ signal }) => fetchX(signal)`, so leaving a page aborts its requests.
 */
export const api = axios.create({
  baseURL: API_BASE_URL,
  // Absolute request URLs stay under baseURL, so a request never leaves the API origin.
  allowAbsoluteUrls: false,
  // The fetch adapter runs the timeout on its own timer, so it applies the same way in every
  // browser and in tests. It sends `credentials: 'same-origin'`, so the refresh cookie goes along.
  adapter: 'fetch',
  timeout: DEFAULT_REQUEST_TIMEOUT_MS,
});

api.interceptors.request.use((config) => {
  // Read at request time, so a token set after this module loaded is used.
  const token = getAccessToken();
  // The token goes only to our API: never to an absolute URL or another base URL.
  if (token !== null && isApiRequest(config)) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  // Remembers the token session, so an answer that arrives after the session ended is refused.
  // Kept on a retry: the epoch of the first send decides whether the answer may be used.
  config.sessionEpoch ??= getSessionEpoch();
  return config;
});

const authRefresh = createAuthRefresh(api);

/** Refreshes the access token once for all callers; see `auth-refresh.ts`. */
export const refreshAccessToken = authRefresh.refreshAccessToken;

/** Resolves when the refresh running now has settled. Logout waits on it; see `auth-refresh.ts`. */
export const whenRefreshSettled = authRefresh.whenRefreshSettled;

/** The refresh cooldown of the current session that is still running, or null. */
export const refreshCooldown = authRefresh.refreshCooldown;

/** Lets an explicit retry skip a short transient refresh cooldown. */
export const clearTransientCooldown = authRefresh.clearTransientCooldown;

/** Refuses an answer that belongs to a token session that has already ended. */
function refuseEndedSession(
  config: InternalAxiosRequestConfig | undefined,
): void {
  if (config !== undefined && config.sessionEpoch !== getSessionEpoch()) {
    throw new SessionEndedError();
  }
}

// Response interceptors are registered in this order, and axios runs them in
// registration order:
// 0. Session check (task 13.5): an answer to a request of an ended token session is refused, so
//    it is never retried and never handed to the caller.
// 1. Token refresh and one retry on 401 (task 13.3). It must run BEFORE the problem
//    mapper, so a 401 is retried before it is turned into an error. A refused refresh
//    rethrows the original 401, which the mapper then turns into a `ProblemDetailsError`.
// 2. Problem Details mapper: turns `application/problem+json` responses into a
//    typed `ProblemDetailsError`; a problem body that fails its schema is logged and
//    thrown as a `ContractError`; every other failure is rethrown unchanged.
// 3. Secret scrub: runs last, after the refresh has read the bearer. It removes the bearer
//    and the body from the config of a failed request, so no error object carries them.
api.interceptors.response.use(
  (response) => {
    refuseEndedSession(response.config);
    return response;
  },
  (error: unknown) => {
    if (axios.isAxiosError(error)) {
      refuseEndedSession(error.config);
    }
    throw error;
  },
);
api.interceptors.response.use(
  (response) => response,
  authRefresh.handleUnauthorized,
);
api.interceptors.response.use((response) => response, toProblemDetailsError);
api.interceptors.response.use(undefined, (error: unknown) => {
  if (axios.isAxiosError(error)) {
    scrubRequestSecrets(error);
  }
  throw error;
});

/**
 * Removes the bearer and the body from the request config an error keeps. Logs and error objects
 * are then safe to serialize; `toErrorLogContext` still reads the method and the URL.
 */
function scrubRequestSecrets(error: AxiosError): void {
  // The underlying request object holds the headers too: the fetch adapter keeps the `Request` it
  // sent, with its Authorization header, on the error and on the response.
  error.request = undefined;
  scrubConfig(error.config);
  if (error.response !== undefined) {
    error.response.request = undefined;
    if (error.response.config !== error.config) {
      scrubConfig(error.response.config);
    }
  }
}

function scrubConfig(config: InternalAxiosRequestConfig | undefined): void {
  if (config === undefined) {
    return;
  }
  config.headers.delete('Authorization');
  config.data = undefined;
}
