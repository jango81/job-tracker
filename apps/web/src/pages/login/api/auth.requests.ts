import { accessTokenResponseSchema, api, parseResponse } from '@/shared/api';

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
  const res = await api.post('/auth/login', credentials);
  const { accessToken } = parseResponse(
    accessTokenResponseSchema,
    res.data,
    'POST /auth/login',
  );
  return accessToken;
}

/** Creates the account and returns the access token, as `login` does. */
export async function register(credentials: Credentials): Promise<string> {
  const res = await api.post('/auth/register', credentials);
  const { accessToken } = parseResponse(
    accessTokenResponseSchema,
    res.data,
    'POST /auth/register',
  );
  return accessToken;
}
