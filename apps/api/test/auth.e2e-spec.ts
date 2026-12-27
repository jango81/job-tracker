import { createHash } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, type Repository } from 'typeorm';
import { onTestFinished } from 'vitest';
import { Session } from '@/auth/entities/session.entity.js';
import { API_PREFIX, API_VERSION } from '@/common/constants.js';
import { LOGOUT_THROTTLE } from '@/throttling/throttling.constants.js';
import { ArrivalBarrier } from './utils/arrival-barrier.js';
import { readRefreshCookie, refreshCookieHeader } from './utils/auth-cookie.js';
import { createTestApp } from './utils/create-test-app.js';
import { TestInfrastructure } from './utils/test-infrastructure.js';

const AUTH_PATH = `/${API_PREFIX}/v${API_VERSION}/auth`;
const EMAIL = 'jane.doe@example.com';
const PASSWORD = 'correct horse battery staple';
const WRONG_PASSWORD = 'correct horse battery stapler';
const UNKNOWN_EMAIL = 'nobody@example.com';
/** Default REFRESH_TOKEN_TTL_SECONDS (30 days). */
const REFRESH_TTL_SECONDS = '2592000';
/** Default JWT_ACCESS_TTL_SECONDS (15 minutes). */
const ACCESS_TTL_SECONDS = 900;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
/** Refresh requests sent at once with the same token in the race test. */
const CONCURRENT_REFRESHES = 2;
/**
 * How long the race test polls for a backend queued on the row lock. It must stay below
 * the test timeout (Vitest default 5 s), so a missed lock reports the failed assertion
 * instead of a timeout.
 */
const LOCK_WAIT_TIMEOUT_MS = 2500;
/** Lifetime that makes an access token expired the moment it is signed. */
const ALREADY_EXPIRED_SECONDS = -60;
/** Claims of the expired access token; logout must not care whose token it is. */
const EXPIRED_TOKEN_USER_ID = '0b9c8a52-6a7e-4f53-9d3b-3c1f2a4e5d60';
const EXPIRED_TOKEN_SESSION_ID = '5d2e7f10-1c3b-4a8e-9f6d-2b4c6e8a0f12';
const RATE_LIMITED_TYPE = 'https://job-tracker.example/errors/rate-limited';
/** The block lasts one full window of `LOGOUT_THROTTLE`, in seconds. */
const LOGOUT_RETRY_AFTER_SECONDS = '60';
const UNAUTHENTICATED_TYPE =
  'https://job-tracker.example/errors/unauthenticated';

/** SHA-256 hex digest, the form in which the sessions table stores refresh tokens. */
function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** A problem document without its per-request id, for comparing two responses. */
function withoutRequestId(
  body: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(body).filter(([key]) => key !== 'requestId'),
  );
}

describe('auth endpoints (e2e)', () => {
  let app: NestExpressApplication;
  let infrastructure: TestInfrastructure;

  beforeAll(async () => {
    app = await createTestApp();
    infrastructure = new TestInfrastructure(app);
  });

  beforeEach(async () => {
    await infrastructure.reset();
  });

  afterAll(async () => {
    await app.close();
  });

  function register(email = EMAIL, password = PASSWORD): request.Test {
    return request(app.getHttpServer())
      .post(`${AUTH_PATH}/register`)
      .send({ email, password });
  }

  function login(email = EMAIL, password = PASSWORD): request.Test {
    return request(app.getHttpServer())
      .post(`${AUTH_PATH}/login`)
      .send({ email, password });
  }

  function logout(token?: string): request.Test {
    const call = request(app.getHttpServer()).post(`${AUTH_PATH}/logout`);
    return token === undefined
      ? call
      : call.set('Cookie', refreshCookieHeader(token));
  }

  function refresh(token?: string): request.Test {
    const call = request(app.getHttpServer()).post(`${AUTH_PATH}/refresh`);
    return token === undefined
      ? call
      : call.set('Cookie', refreshCookieHeader(token));
  }

  /** Registers the default user and returns its access and refresh tokens. */
  async function registerSession(): Promise<{
    accessToken: string;
    refreshToken: string;
  }> {
    const response = await register();
    const cookie = readRefreshCookie(response);
    if (cookie === undefined) {
      throw new Error('register did not set the refresh token cookie');
    }
    return {
      accessToken: String(response.body.accessToken),
      refreshToken: cookie.value,
    };
  }

  /**
   * Holds every session lookup until both requests have read the session, so both
   * pass the lookup and race on the conditional rotation UPDATE in PostgreSQL.
   */
  function holdLookupsUntilBothArrive(): void {
    const sessions = app.get<Repository<Session>>(getRepositoryToken(Session));
    const findOneBy = sessions.findOneBy.bind(sessions);
    const barrier = new ArrivalBarrier(CONCURRENT_REFRESHES);
    vi.spyOn(sessions, 'findOneBy').mockImplementation(async (where) => {
      const session = await findOneBy(where);
      await barrier.arrive();
      return session;
    });
  }

  /** Rotates a refresh token and returns the new one from the cookie. */
  async function rotate(refreshToken: string): Promise<string> {
    const response = await refresh(refreshToken);
    const cookie = readRefreshCookie(response);
    if (cookie === undefined) {
      throw new Error('refresh did not set the refresh token cookie');
    }
    return cookie.value;
  }

  it('completes a smoke run of the session flow: register, me, refresh, logout', async () => {
    const { accessToken, refreshToken } = await registerSession();

    const me = await request(app.getHttpServer())
      .get(`${AUTH_PATH}/me`)
      .set('Authorization', `Bearer ${accessToken}`);
    const refreshed = await refresh(refreshToken);
    const loggedOut = await logout(readRefreshCookie(refreshed)?.value ?? '');

    expect(me.status).toBe(200);
    expect(refreshed.status).toBe(200);
    expect(loggedOut.status).toBe(204);
  });

  describe('POST /register', () => {
    it('returns 201 with a Bearer access token', async () => {
      const response = await register();

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        accessToken: expect.any(String),
        tokenType: 'Bearer',
        expiresIn: ACCESS_TTL_SECONDS,
      });
    });

    it('sets the refresh token cookie with the exact security attributes', async () => {
      const response = await register();

      const cookie = readRefreshCookie(response);
      expect(cookie?.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(Object.fromEntries(cookie?.attributes ?? [])).toEqual({
        'max-age': REFRESH_TTL_SECONDS,
        path: '/api/v1/auth',
        expires: expect.any(String),
        httponly: '',
        secure: '',
        samesite: 'Strict',
      });
    });

    it('stores the email in lowercase, so a differently cased login succeeds', async () => {
      await register('Jane.Doe@Example.COM');

      const response = await login('jane.doe@example.com');

      expect(response.status).toBe(200);
    });

    it('returns 409 conflict with a generic detail for a taken email', async () => {
      await register();

      const response = await register('JANE.DOE@example.com');

      expect(response.status).toBe(409);
      expect(response.body.detail).toBe(
        'The email address cannot be registered.',
      );
      expect(response.text).not.toContain(EMAIL);
    });

    it.each([
      ['7 characters', 'a'.repeat(7), 400],
      ['8 characters', 'a'.repeat(8), 201],
      ['128 characters', 'a'.repeat(128), 201],
      ['129 characters', 'a'.repeat(129), 400],
    ])('answers a password of %s with %i', async (_label, password, status) => {
      const response = await register(EMAIL, password);

      expect(response.status).toBe(status);
    });

    it('rejects unknown fields with validation-error', async () => {
      const response = await request(app.getHttpServer())
        .post(`${AUTH_PATH}/register`)
        .send({ email: EMAIL, password: PASSWORD, role: 'admin' });

      expect(response.status).toBe(400);
      expect(response.body.errors).toEqual([
        { pointer: '#/role', detail: 'Unknown field.' },
      ]);
    });

    it('never returns the password hash or the refresh token in the body', async () => {
      const response = await register();

      const refreshToken = readRefreshCookie(response)?.value ?? '';
      const refreshTokenHash = sha256Hex(refreshToken);
      expect(response.text).not.toMatch(/passwordHash|\$argon2/);
      expect(response.text).not.toContain(refreshToken);
      expect(response.text).not.toContain(refreshTokenHash);
    });
  });

  describe('POST /login', () => {
    it('returns 200 with an access token and a new refresh token cookie', async () => {
      await register();

      const response = await login();

      expect(response.status).toBe(200);
      expect(response.body.tokenType).toBe('Bearer');
      expect(readRefreshCookie(response)?.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    });

    it('answers an unknown email and a wrong password identically', async () => {
      await register();
      const unknownEmail = await login(UNKNOWN_EMAIL, PASSWORD);

      const wrongPassword = await login(EMAIL, WRONG_PASSWORD);

      expect(wrongPassword.status).toBe(401);
      expect(unknownEmail.status).toBe(401);
      expect(withoutRequestId(wrongPassword.body)).toEqual(
        withoutRequestId(unknownEmail.body),
      );
      expect(withoutRequestId(wrongPassword.body)).toEqual({
        type: UNAUTHENTICATED_TYPE,
        title: 'Authentication required',
        status: 401,
        detail: 'Invalid email or password.',
        instance: '/api/v1/auth/login',
      });
    });
  });

  describe('POST /refresh', () => {
    it('returns 401 without the refresh token cookie', async () => {
      const response = await refresh();

      expect(response.status).toBe(401);
      expect(response.body.type).toBe(UNAUTHENTICATED_TYPE);
    });

    it('returns 401 for an unknown refresh token', async () => {
      const response = await refresh('unknown-refresh-token');

      expect(response.status).toBe(401);
    });

    it('sets a new refresh token that differs from the presented one', async () => {
      const { refreshToken } = await registerSession();

      const rotatedToken = await rotate(refreshToken);

      expect(rotatedToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(rotatedToken).not.toBe(refreshToken);
    });

    it('returns 401 when a refresh token is replayed after rotation', async () => {
      const { refreshToken } = await registerSession();
      await rotate(refreshToken);

      const response = await refresh(refreshToken);

      expect(response.status).toBe(401);
    });

    it('keeps the rotated refresh token usable', async () => {
      const { refreshToken } = await registerSession();
      const rotatedToken = await rotate(refreshToken);

      const response = await refresh(rotatedToken);

      expect(response.status).toBe(200);
    });

    it('keeps the rotated refresh token usable after a replay of the previous token is refused', async () => {
      const { refreshToken } = await registerSession();
      const rotatedToken = await rotate(refreshToken);
      await refresh(refreshToken);

      const response = await refresh(rotatedToken);

      expect(response.status).toBe(200);
    });

    describe('with two concurrent requests for the same token', () => {
      afterEach(() => {
        vi.restoreAllMocks();
      });

      it('lets exactly one refresh win and stores the hash of its new token', async () => {
        const { refreshToken } = await registerSession();
        holdLookupsUntilBothArrive();

        const responses = await Promise.all([
          refresh(refreshToken),
          refresh(refreshToken),
        ]);

        const winner = responses.find((response) => response.status === 200);
        const winningToken = readRefreshCookie(winner ?? responses[0])?.value;
        const sessions = await app
          .get(DataSource)
          .getRepository(Session)
          .find();
        const statuses = responses.map((response) => response.status);
        expect(statuses.toSorted((left, right) => left - right)).toEqual([
          200, 401,
        ]);
        expect(winningToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
        expect(sessions).toHaveLength(1);
        expect(sessions[0].refreshTokenHash).toBe(
          sha256Hex(winningToken ?? ''),
        );
      });
    });
  });

  describe('GET /me', () => {
    it('returns the current user without credentials', async () => {
      const { accessToken } = await registerSession();

      const response = await request(app.getHttpServer())
        .get(`${AUTH_PATH}/me`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        id: expect.stringMatching(UUID_PATTERN),
        email: EMAIL,
        createdAt: expect.stringMatching(ISO_DATE_PATTERN),
      });
    });

    it('returns 401 without an access token', async () => {
      const response = await request(app.getHttpServer()).get(
        `${AUTH_PATH}/me`,
      );

      expect(response.status).toBe(401);
    });
  });

  describe('POST /logout', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('clears the cookie with the same path and flags', async () => {
      const { refreshToken } = await registerSession();

      const response = await logout(refreshToken);

      const cookie = readRefreshCookie(response);
      expect(response.status).toBe(204);
      expect(Object.fromEntries(cookie?.attributes ?? [])).toEqual({
        path: '/api/v1/auth',
        expires: 'Thu, 01 Jan 1970 00:00:00 GMT',
        httponly: '',
        secure: '',
        samesite: 'Strict',
      });
    });

    it('ends the session without an access token, so a later refresh returns 401', async () => {
      const { refreshToken } = await registerSession();
      await logout(refreshToken);

      const response = await refresh(refreshToken);

      expect(response.status).toBe(401);
    });

    it('returns 204 when the access token sent along has expired', async () => {
      const { refreshToken } = await registerSession();
      const expiredAccessToken = await app
        .get(JwtService, { strict: false })
        .signAsync(
          { sub: EXPIRED_TOKEN_USER_ID, sid: EXPIRED_TOKEN_SESSION_ID },
          { expiresIn: ALREADY_EXPIRED_SECONDS },
        );

      const response = await logout(refreshToken).set(
        'Authorization',
        `Bearer ${expiredAccessToken}`,
      );

      expect(response.status).toBe(204);
    });

    it('wins against a refresh that already read the session: the refresh gets 401 and no session is left', async () => {
      const { refreshToken } = await registerSession();
      let signalSessionRead!: () => void;
      const sessionRead = new Promise<void>((resolve) => {
        signalSessionRead = resolve;
      });
      let releaseRefresh!: () => void;
      const logoutDone = new Promise<void>((resolve) => {
        releaseRefresh = resolve;
      });
      const sessionsRepository = app.get<Repository<Session>>(
        getRepositoryToken(Session),
      );
      const findOneBy = sessionsRepository.findOneBy.bind(sessionsRepository);
      vi.spyOn(sessionsRepository, 'findOneBy').mockImplementation(
        async (where) => {
          const session = await findOneBy(where);
          signalSessionRead();
          await logoutDone;
          return session;
        },
      );
      // A supertest request is lazy; `then` is what sends it.
      const pendingRefresh = Promise.resolve(refresh(refreshToken));
      await sessionRead;

      const loggedOut = await logout(refreshToken);
      releaseRefresh();
      const refreshed = await pendingRefresh;

      const sessions = await app.get(DataSource).getRepository(Session).find();
      expect(loggedOut.status).toBe(204);
      expect(refreshed.status).toBe(401);
      expect(sessions).toHaveLength(0);
    });

    it('ends the session when it is logged out with the token that was rotated just before', async () => {
      const { refreshToken } = await registerSession();
      await rotate(refreshToken);

      const response = await logout(refreshToken);

      const sessions = await app.get(DataSource).getRepository(Session).find();
      expect(response.status).toBe(204);
      expect(sessions).toHaveLength(0);
    });

    it('refuses both the previous and the rotated refresh token after logout with the previous one', async () => {
      const { refreshToken } = await registerSession();
      const rotatedToken = await rotate(refreshToken);
      await logout(refreshToken);

      const withPrevious = await refresh(refreshToken);
      const withRotated = await refresh(rotatedToken);

      expect(withPrevious.status).toBe(401);
      expect(withRotated.status).toBe(401);
    });

    it('waits for a rotation that commits after logout read the row and still ends the session', async () => {
      const { refreshToken } = await registerSession();
      const dataSource = app.get(DataSource);
      const sessionsRepository = app.get<Repository<Session>>(
        getRepositoryToken(Session),
      );
      let signalRotated!: () => void;
      const rotated = new Promise<void>((resolve) => {
        signalRotated = resolve;
      });
      let releaseRotation!: () => void;
      const released = new Promise<void>((resolve) => {
        releaseRotation = resolve;
      });
      // Keeps the rotation transaction open, and its row lock held, until the test releases it.
      onTestFinished(() => releaseRotation());
      vi.spyOn(sessionsRepository, 'update').mockImplementation(
        async (criteria, values) =>
          dataSource.transaction(async (manager) => {
            const result = await manager.update(Session, criteria, values);
            signalRotated();
            await released;
            return result;
          }),
      );
      // A supertest request is lazy; `Promise.resolve` calls `then`, which sends it.
      const pendingRefresh = Promise.resolve(refresh(refreshToken));
      await rotated;

      const pendingLogout = Promise.resolve(logout(refreshToken));
      // The logout DELETE must queue behind the uncommitted rotation before it is released.
      await vi.waitFor(
        async () => {
          const waiting: { count: number }[] = await dataSource.query(
            `SELECT count(*)::int AS count FROM pg_stat_activity
             WHERE datname = current_database() AND wait_event_type = 'Lock'`,
          );
          expect(waiting[0].count).toBeGreaterThan(0);
        },
        { timeout: LOCK_WAIT_TIMEOUT_MS },
      );
      releaseRotation();
      const [refreshed, loggedOut] = await Promise.all([
        pendingRefresh,
        pendingLogout,
      ]);

      const sessions = await dataSource.getRepository(Session).find();
      expect(refreshed.status).toBe(200);
      expect(loggedOut.status).toBe(204);
      expect(sessions).toHaveLength(0);
    });

    it('does not end the session when logged out with a token rotated twice', async () => {
      const { refreshToken } = await registerSession();
      const rotatedOnce = await rotate(refreshToken);
      await rotate(rotatedOnce);

      const response = await logout(refreshToken);

      const sessions = await app.get(DataSource).getRepository(Session).find();
      expect(response.status).toBe(204);
      expect(sessions).toHaveLength(1);
    });

    it('keeps the other sessions of the same user and the sessions of other users', async () => {
      const { refreshToken } = await registerSession();
      await rotate(refreshToken);
      const otherSessionOfSameUser = await login();
      const otherSessionToken =
        readRefreshCookie(otherSessionOfSameUser)?.value ?? '';
      const otherUser = await register('other.person@example.com');
      const otherUserToken = readRefreshCookie(otherUser)?.value ?? '';

      await logout(refreshToken);

      const remaining = await app.get(DataSource).getRepository(Session).find();
      expect(
        remaining.map((session) => session.refreshTokenHash).toSorted(),
      ).toEqual(
        [sha256Hex(otherSessionToken), sha256Hex(otherUserToken)].toSorted(),
      );
    });

    it('returns 204 and clears the cookie without a refresh token cookie', async () => {
      const response = await logout();

      expect(response.status).toBe(204);
      expect(readRefreshCookie(response)?.value).toBe('');
    });

    it('returns 204 and clears the cookie for an unknown refresh token', async () => {
      const response = await logout('unknown-refresh-token');

      expect(response.status).toBe(204);
      expect(readRefreshCookie(response)?.value).toBe('');
    });

    it('answers the request over the limit with 429 and Retry-After', async () => {
      for (let attempt = 0; attempt < LOGOUT_THROTTLE.limit; attempt += 1) {
        await logout();
      }

      const response = await logout();

      expect(response.status).toBe(429);
      expect(response.headers['retry-after']).toBe(LOGOUT_RETRY_AFTER_SECONDS);
      expect(response.body.type).toBe(RATE_LIMITED_TYPE);
    });
  });
});
