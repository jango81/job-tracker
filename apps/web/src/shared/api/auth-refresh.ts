import axios, {
  type AxiosError,
  type AxiosInstance,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import { z } from 'zod';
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

/**
 * Builds the token refresh and the 401 retry for one axios instance. A factory, not a module
 * singleton, so `client.ts` can call it and pass its own instance without an import cycle.
 */
export function createAuthRefresh(client: AxiosInstance): {
  refreshAccessToken: () => Promise<string>;
  handleUnauthorized: (error: unknown) => Promise<AxiosResponse>;
} {
  // Shared by every caller that needs a new token while one refresh is running: the refresh
  // token rotates, so a second refresh with the old cookie would fail and end the session.
  let inFlight: Promise<string> | null = null;

  function refreshAccessToken(): Promise<string> {
    inFlight ??= requestNewAccessToken().finally(() => {
      inFlight = null;
    });
    return inFlight;
  }

  async function requestNewAccessToken(): Promise<string> {
    let response: AxiosResponse;
    try {
      // No AbortSignal: the refresh is shared by several callers, so one caller's cancel must not
      // abort it for the others.
      response = await client.post(REFRESH_PATH);
    } catch (error: unknown) {
      if (isRefusedRefresh(error)) {
        setAccessToken(null);
      }
      throw error;
    }
    const { accessToken } = parseResponse(
      accessTokenResponseSchema,
      response.data,
      'POST /auth/refresh',
    );
    setAccessToken(accessToken);
    return accessToken;
  }

  async function handleUnauthorized(error: unknown): Promise<AxiosResponse> {
    if (!isRetryableUnauthorized(error)) {
      throw error;
    }
    const config = error.config;
    config.authRetried = true;

    // Another request already refreshed the token after this one was sent: retry with the new
    // token instead of refreshing again.
    if (currentBearer() !== sentBearer(config)) {
      return retry(config);
    }

    try {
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
 * Only a 401 of a real, non-cancelled request that was not retried yet, and that is not an
 * `/auth/*` call, may trigger a refresh. An `/auth/*` 401 is a real answer (wrong password,
 * refresh refused), not an expired token.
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
    !isAuthPath(error.config.url)
  );
}

function isAuthPath(url: string | undefined): boolean {
  const path = (url ?? '').split(/[?#]/, 1)[0] ?? '';
  return /^\/?auth(\/|$)/.test(path);
}

/** The server refused the refresh cookie: the session is over. */
function isRefusedRefresh(error: unknown): boolean {
  if (error instanceof ProblemDetailsError) {
    return error.status === 401;
  }
  return axios.isAxiosError(error) && error.response?.status === 401;
}

function currentBearer(): string | null {
  const token = getAccessToken();
  return token === null ? null : `Bearer ${token}`;
}

function sentBearer(config: InternalAxiosRequestConfig): string | null {
  const header = config.headers.get('Authorization');
  return typeof header === 'string' ? header : null;
}
