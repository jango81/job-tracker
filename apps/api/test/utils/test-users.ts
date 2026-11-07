import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AUTH_ROUTE } from '@/auth/auth.constants.js';
import { API_PREFIX, API_VERSION } from '@/common/constants.js';

/** Password of every user registered through `registerUser`. */
export const TEST_USER_PASSWORD = 'correct horse battery staple';

/** Base path of the auth endpoints. */
const AUTH_PATH = `/${API_PREFIX}/v${API_VERSION}/${AUTH_ROUTE}`;

/** A user registered through the real API, ready to call protected endpoints. */
export interface RegisteredUser {
  /** Access token for the `Authorization: Bearer` header. */
  readonly accessToken: string;
  /** Id of the new user, as returned by `GET /auth/me`. */
  readonly userId: string;
}

/**
 * Registers a user through `POST /auth/register` and reads its id from
 * `GET /auth/me`, so e2e tests act as a real, authenticated client.
 *
 * @param app - An initialized e2e app (see `createTestApp`).
 * @param email - Email of the new user; must be unique within the test.
 * @throws Error when registration or the id lookup fails.
 */
export async function registerUser(
  app: INestApplication,
  email: string,
): Promise<RegisteredUser> {
  const registered = await request(app.getHttpServer())
    .post(`${AUTH_PATH}/register`)
    .send({ email, password: TEST_USER_PASSWORD });
  if (registered.status !== 201) {
    throw new Error(`registration failed with ${registered.status}`);
  }
  const accessToken = String(registered.body.accessToken);
  const me = await request(app.getHttpServer())
    .get(`${AUTH_PATH}/me`)
    .set('Authorization', `Bearer ${accessToken}`);
  if (me.status !== 200) {
    throw new Error(`GET /auth/me failed with ${me.status}`);
  }
  return { accessToken, userId: String(me.body.id) };
}
