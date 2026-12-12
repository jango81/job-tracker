import { api } from '@/shared/api';

/**
 * Ends the server session of the refresh cookie. The API answers 204 whether or not a session was
 * found, so the call has no result. It needs no access token, so it works after a failed sign-in.
 */
export async function logout(): Promise<void> {
  await api.post('/auth/logout');
}
