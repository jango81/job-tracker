import {
  accessTokenResponseSchema,
  api,
  parseResponse,
  withRefreshLock,
} from '@/shared/api';

/** The sign-in or sign-up form values. They are sent as the request body and never logged. */
export interface Credentials {
  email: string;
  password: string;
}

/**
 * Signs in and returns the access token. The refresh cookie comes with the same response, so the
 * next refresh needs no further call.
 */
export async function login(credentials: Credentials): Promise<string> {
  // The answer sets the refresh cookie: not while another tab's refresh or logout is on its way.
  const res = await withRefreshLock(() => api.post('/auth/login', credentials));
  const { accessToken } = parseResponse(
    accessTokenResponseSchema,
    res.data,
    'POST /auth/login',
  );
  return accessToken;
}

/** Creates the account and returns the access token, as `login` does. */
export async function register(credentials: Credentials): Promise<string> {
  const res = await withRefreshLock(() =>
    api.post('/auth/register', credentials),
  );
  const { accessToken } = parseResponse(
    accessTokenResponseSchema,
    res.data,
    'POST /auth/register',
  );
  return accessToken;
}

export interface LogoutOptions {
  /** Milliseconds to wait for the answer; the client default when left out. */
  timeoutMs?: number;
}

/**
 * Ends the server session of the refresh cookie. The API answers 204 whether or not a session was
 * found, so the call has no result. It needs no access token, so it works after a failed sign-in.
 */
export async function logout({ timeoutMs }: LogoutOptions = {}): Promise<void> {
  await api.post('/auth/logout', undefined, { timeout: timeoutMs });
}
