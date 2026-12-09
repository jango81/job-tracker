import axios, {
  type AxiosError,
  type AxiosInstance,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import { z } from 'zod';
import { isApiRequest } from './api-base';
import { parseResponse } from './parse-response';
import { ProblemDetailsError } from './problem-details';
import { notifySessionExpired } from './session-events';
import { getAccessToken, setAccessToken } from './token-store';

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
} {
  // Shared by every caller that needs a new token while one refresh is running: the refresh
  // token rotates, so a second refresh with the old cookie would fail and end the session.
  let inFlight: Promise<string> | null = null;
  // Set after a transient refresh failure (network, 429, 503, a contract break). While it is
  // active no refresh request is sent, so a burst of 401s cannot hammer a failing server.
  let cooldown: Cooldown | null = null;

  /**
   * Resolves with a new access token. During a cooldown it rejects with the failure that started
   * it, without a network call. Callers that need a token again later can retry then.
   */
  async function refreshAccessToken(): Promise<string> {
    if (cooldown !== null && now() < cooldown.until) {
      throw cooldown.error;
    }
    inFlight ??= requestNewAccessToken().finally(() => {
      inFlight = null;
    });
    return inFlight;
  }

  async function requestNewAccessToken(): Promise<string> {
    try {
      // No AbortSignal: the refresh is shared by several callers, so one caller's cancel must not
      // abort it for the others.
      const response = await client.post(REFRESH_PATH);
      const { accessToken } = parseResponse(
        accessTokenResponseSchema,
        response.data,
        'POST /auth/refresh',
      );
      setAccessToken(accessToken);
      cooldown = null;
      return accessToken;
    } catch (error: unknown) {
      if (isRefusedRefresh(error)) {
        // The session is over: no cooldown, the next call gets the server's answer.
        setAccessToken(null);
        cooldown = null;
      } else {
        cooldown = {
          until: now() + cooldownMs(error),
          error: toError(error),
        };
      }
      throw error;
    }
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
    // The request interceptor sets the Authorization header again when a token is in memory.
    // Removing the old one keeps a stale bearer from being sent when no token is left.
    config.headers.delete('Authorization');
    return client(config);
  }

  return { refreshAccessToken, handleUnauthorized };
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
 * How long to stay off refreshes after this failure: the `retryAfterSeconds` of a 429 problem,
 * capped at `MAX_RETRY_AFTER_SECONDS` so a huge value cannot lock the session, otherwise a fixed
 * short cooldown.
 */
function cooldownMs(error: unknown): number {
  if (
    error instanceof ProblemDetailsError &&
    error.status === 429 &&
    error.problem.retryAfterSeconds !== undefined
  ) {
    return (
      Math.min(error.problem.retryAfterSeconds, MAX_RETRY_AFTER_SECONDS) * 1000
    );
  }
  return DEFAULT_COOLDOWN_MS;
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
