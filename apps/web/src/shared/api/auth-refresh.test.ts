import axios, { AxiosError, AxiosHeaders } from 'axios';
import { http, HttpResponse } from 'msw';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from 'vitest';
import { server } from '../../../test/msw/server';
import {
  FakeLockManager,
  installLockManager,
  uninstallLockManager,
} from '../../../test/fake-lock-manager';
import { logger } from '@/shared/lib';
import {
  ME_URL,
  REFRESH_URL,
  problemResponse,
  refreshFails,
  refreshSucceeds,
  unauthenticatedResponse,
  unavailableResponse,
} from '../../../test/msw/handlers/auth';
import { api, refreshAccessToken, whenRefreshSettled } from './client';
import { createAuthRefresh, REFRESH_LOCK_NAME } from './auth-refresh';
import { ContractError } from './contract-error';
import { ProblemDetailsError } from './problem-details';
import { SessionEndedError } from './session-ended-error';
import { onSessionExpired } from './session-events';
import {
  beginLogout,
  endLogout,
  endTokenSession,
  getAccessToken,
  setAccessToken,
  startTokenSession,
} from './token-store';
import { buildAccessToken } from '../../../test/access-token';

const NEW_TOKEN = buildAccessToken('new-token');
const UNUSED_TOKEN = buildAccessToken('unused-token');
const FRESH_TOKEN = buildAccessToken('fresh-token');
const TOKEN_1 = buildAccessToken('token-1');
const TOKEN_2 = buildAccessToken('token-2');
const LATE_TOKEN = buildAccessToken('late-token');
const NEW_SESSION_TOKEN = buildAccessToken('new-session-token');
const LOCKED_TOKEN = buildAccessToken('locked-token');
const AFTER_WAIT_TOKEN = buildAccessToken('after-wait-token');
const UNWANTED_TOKEN = buildAccessToken('unwanted-token');
const UNLOCKED_TOKEN = buildAccessToken('unlocked-token');
const FALLBACK_TOKEN = buildAccessToken('fallback-token');

const PING_PATH = '/ping';
const PING_URL = `/api/v1${PING_PATH}`;
const ABORT_URL = '/api/v1/aborted';
const LOGIN_URL = '/api/v1/auth/login';
const REGISTER_URL = '/api/v1/auth/register';
const LOGOUT_URL = '/api/v1/auth/logout';
const FOREIGN_ORIGIN = 'https://other.example';

/** Milliseconds the default cooldown lasts after a transient refresh failure. */
const DEFAULT_COOLDOWN_MS = 5_000;

/**
 * The clock the refresh reads. It only moves forward: a test advances it past a cooldown, and each
 * test starts later than the previous one, so no cooldown leaks from one test to the next.
 */
let clockMs = 1_000_000;

function advanceClock(ms: number): void {
  clockMs += ms;
}

const unsubscribers: Array<() => void> = [];

beforeEach(() => {
  advanceClock(60_000);
  vi.spyOn(Date, 'now').mockImplementation(() => clockMs);
});

afterEach(() => {
  setAccessToken(null);
  for (const unsubscribe of unsubscribers.splice(0)) {
    unsubscribe();
  }
});

/** Registers a listener for session expiry that is removed after the test. */
function listenForSessionExpiry(): Mock {
  const listener = vi.fn();
  unsubscribers.push(onSessionExpired(listener));
  return listener;
}

/** Resolves when `resolve` is called; a test holds a response until it decides. */
function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** Resolves a rejected promise to its reason, so a test can assert on the error. */
async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.catch((reason: unknown) => reason);
}

/** The HTTP status of a Problem Details error, or undefined for any other error. */
function statusOf(error: unknown): number | undefined {
  return error instanceof ProblemDetailsError ? error.status : undefined;
}

describe('auth refresh on 401', () => {
  it('refreshes once and retries the request with the new token', async () => {
    setAccessToken('old-token');
    const pingAuthorizations: Array<string | null> = [];
    let refreshCalls = 0;
    server.use(
      http.get(PING_URL, ({ request }) => {
        const authorization = request.headers.get('authorization');
        pingAuthorizations.push(authorization);
        if (authorization === `Bearer ${NEW_TOKEN}`) {
          return HttpResponse.json({ ok: true });
        }
        return unauthenticatedResponse(PING_URL);
      }),
      refreshSucceeds(NEW_TOKEN, () => {
        refreshCalls += 1;
      }),
    );

    const response = await api.get(PING_PATH);

    expect(response.data).toEqual({ ok: true });
    expect(refreshCalls).toBe(1);
    expect(pingAuthorizations).toEqual([
      'Bearer old-token',
      `Bearer ${NEW_TOKEN}`,
    ]);
    expect(getAccessToken()).toBe(NEW_TOKEN);
  });

  it('shares one refresh between two requests that fail together', async () => {
    setAccessToken('old-token');
    // Both requests must be answered 401 before either one may refresh, so the second
    // request really waits on the first request's refresh.
    const bothRejected = deferred();
    let oldTokenRequests = 0;
    let refreshCalls = 0;
    server.use(
      http.get(PING_URL, async ({ request }) => {
        const authorization = request.headers.get('authorization');
        if (authorization === `Bearer ${NEW_TOKEN}`) {
          return HttpResponse.json({ ok: true });
        }
        oldTokenRequests += 1;
        if (oldTokenRequests === 2) {
          bothRejected.resolve();
        }
        await bothRejected.promise;
        return unauthenticatedResponse(PING_URL);
      }),
      refreshSucceeds(NEW_TOKEN, () => {
        refreshCalls += 1;
      }),
    );

    const responses = await Promise.all([
      api.get(PING_PATH),
      api.get(PING_PATH),
    ]);

    expect(responses.map((response) => response.data)).toEqual([
      { ok: true },
      { ok: true },
    ]);
    expect(refreshCalls).toBe(1);
  });

  it('rejects with the 401 of the retry and does not refresh again', async () => {
    setAccessToken('old-token');
    let pingRequests = 0;
    let refreshCalls = 0;
    server.use(
      http.get(PING_URL, () => {
        pingRequests += 1;
        return unauthenticatedResponse(PING_URL);
      }),
      refreshSucceeds(NEW_TOKEN, () => {
        refreshCalls += 1;
      }),
    );

    const error = await rejectionOf(api.get(PING_PATH));

    expect(error).toBeInstanceOf(ProblemDetailsError);
    expect(error).toMatchObject({ problem: { status: 401 } });
    expect(pingRequests).toBe(2);
    expect(refreshCalls).toBe(1);
  });

  it.each([
    ['POST', LOGIN_URL],
    ['POST', REGISTER_URL],
    ['POST', LOGOUT_URL],
    ['POST', REFRESH_URL],
  ] as const)(
    'does not refresh or retry a 401 from %s %s',
    async (method, url) => {
      setAccessToken('old-token');
      let requests = 0;
      let refreshCalls = 0;
      server.use(
        http.all(url, () => {
          requests += 1;
          return unauthenticatedResponse(url);
        }),
        refreshSucceeds(NEW_TOKEN, () => {
          refreshCalls += 1;
        }),
      );

      const error = await rejectionOf(
        api.request({ method, url: url.replace('/api/v1', '') }),
      );

      expect(error).toBeInstanceOf(ProblemDetailsError);
      expect(error).toMatchObject({ problem: { status: 401 } });
      expect(requests).toBe(1);
      expect(refreshCalls).toBe(0);
    },
  );

  it.each(['auth/login', '/auth/login?x=1', '/auth/login/'])(
    'does not refresh a 401 from the login endpoint written as %s',
    async (url) => {
      setAccessToken('old-token');
      let requests = 0;
      let refreshCalls = 0;
      server.use(
        http.post(LOGIN_URL, () => {
          requests += 1;
          return unauthenticatedResponse(LOGIN_URL);
        }),
        refreshSucceeds(NEW_TOKEN, () => {
          refreshCalls += 1;
        }),
      );

      const error = await rejectionOf(api.post(url, {}));

      expect(statusOf(error)).toBe(401);
      expect(requests).toBe(1);
      expect(refreshCalls).toBe(0);
    },
  );

  it('refreshes a 401 from a path that only starts like a credential endpoint', async () => {
    setAccessToken('old-token');
    let refreshCalls = 0;
    server.use(
      http.get('/api/v1/authors', ({ request }) => {
        if (request.headers.get('authorization') === `Bearer ${NEW_TOKEN}`) {
          return HttpResponse.json({ ok: true });
        }
        return unauthenticatedResponse('/api/v1/authors');
      }),
      refreshSucceeds(NEW_TOKEN, () => {
        refreshCalls += 1;
      }),
    );

    const response = await api.get('/authors');

    expect(response.data).toEqual({ ok: true });
    expect(refreshCalls).toBe(1);
  });

  it('refreshes and retries a 401 from GET /auth/me like any protected resource', async () => {
    setAccessToken('expired');
    const meAuthorizations: Array<string | null> = [];
    let refreshCalls = 0;
    server.use(
      http.get(ME_URL, ({ request }) => {
        const authorization = request.headers.get('authorization');
        meAuthorizations.push(authorization);
        if (authorization === `Bearer ${NEW_TOKEN}`) {
          return HttpResponse.json({ ok: true });
        }
        return unauthenticatedResponse(ME_URL);
      }),
      refreshSucceeds(NEW_TOKEN, () => {
        refreshCalls += 1;
      }),
    );

    const response = await api.get('/auth/me');

    expect(response.data).toEqual({ ok: true });
    expect(meAuthorizations).toEqual(['Bearer expired', `Bearer ${NEW_TOKEN}`]);
    expect(refreshCalls).toBe(1);
  });

  it('rejects with the original 401 and ends the session when the refresh is refused', async () => {
    setAccessToken('old-token');
    const sessionExpired = listenForSessionExpiry();
    let refreshCalls = 0;
    server.use(
      http.get(PING_URL, () => unauthenticatedResponse(PING_URL)),
      refreshFails(() => {
        refreshCalls += 1;
      }),
    );

    const error = await rejectionOf(api.get(PING_PATH));

    expect(error).toBeInstanceOf(ProblemDetailsError);
    expect(error).toMatchObject({
      problem: { status: 401, instance: PING_URL },
    });
    expect(refreshCalls).toBe(1);
    expect(getAccessToken()).toBeNull();
    expect(sessionExpired).toHaveBeenCalledTimes(1);
  });

  it('keeps the token and rethrows the refresh error when the refresh is unavailable', async () => {
    setAccessToken('old-token');
    const sessionExpired = listenForSessionExpiry();
    server.use(
      http.get(PING_URL, () => unauthenticatedResponse(PING_URL)),
      http.post(REFRESH_URL, () => unavailableResponse(REFRESH_URL)),
    );

    const error = await rejectionOf(api.get(PING_PATH));

    expect(error).toBeInstanceOf(ProblemDetailsError);
    expect(error).toMatchObject({ problem: { status: 503 } });
    expect(getAccessToken()).toBe('old-token');
    expect(sessionExpired).not.toHaveBeenCalled();
  });

  it('keeps the token when the refresh fails with a network error', async () => {
    setAccessToken('old-token');
    const sessionExpired = listenForSessionExpiry();
    server.use(
      http.get(PING_URL, () => unauthenticatedResponse(PING_URL)),
      http.post(REFRESH_URL, () => HttpResponse.error()),
    );

    const error = await rejectionOf(api.get(PING_PATH));

    if (!axios.isAxiosError(error)) {
      throw new Error('expected an AxiosError from the refresh');
    }
    expect(error.code).toBe('ERR_NETWORK');
    expect(error.response).toBeUndefined();
    expect(getAccessToken()).toBe('old-token');
    expect(sessionExpired).not.toHaveBeenCalled();
  });

  it('never refreshes after a 500', async () => {
    setAccessToken('old-token');
    let pingRequests = 0;
    let refreshCalls = 0;
    server.use(
      http.get(PING_URL, () => {
        pingRequests += 1;
        return problemResponse(500, 'internal-error', PING_URL);
      }),
      refreshSucceeds(NEW_TOKEN, () => {
        refreshCalls += 1;
      }),
    );

    const error = await rejectionOf(api.get(PING_PATH));

    expect(error).toMatchObject({ problem: { status: 500 } });
    expect(pingRequests).toBe(1);
    expect(refreshCalls).toBe(0);
  });

  it('retries with the token another request already refreshed, without refreshing again', async () => {
    setAccessToken('old-token');
    const pingAuthorizations: Array<string | null> = [];
    let refreshCalls = 0;
    server.use(
      http.get(PING_URL, ({ request }) => {
        const authorization = request.headers.get('authorization');
        pingAuthorizations.push(authorization);
        if (authorization === `Bearer ${NEW_TOKEN}`) {
          return HttpResponse.json({ ok: true });
        }
        // Another request refreshed the token while this one was in flight.
        setAccessToken(NEW_TOKEN);
        return unauthenticatedResponse(PING_URL);
      }),
      refreshSucceeds(UNUSED_TOKEN, () => {
        refreshCalls += 1;
      }),
    );

    const response = await api.get(PING_PATH);

    expect(response.data).toEqual({ ok: true });
    expect(pingAuthorizations).toEqual([
      'Bearer old-token',
      `Bearer ${NEW_TOKEN}`,
    ]);
    expect(refreshCalls).toBe(0);
    expect(getAccessToken()).toBe(NEW_TOKEN);
  });

  it('does not refresh for a request that was aborted before its 401 was handled', async () => {
    let refreshCalls = 0;
    server.use(
      refreshSucceeds(NEW_TOKEN, () => {
        refreshCalls += 1;
      }),
      http.get(ABORT_URL, () => HttpResponse.json({ ok: true })),
    );
    const controller = new AbortController();
    const answered = await api.get('/aborted', { signal: controller.signal });
    controller.abort();
    // The 401 arrives after the caller gave up: the interceptor must not start a refresh for it.
    const failure = new AxiosError(
      'Request failed with status code 401',
      'ERR_BAD_REQUEST',
      answered.config,
      undefined,
      { ...answered, status: 401 },
    );
    const { handleUnauthorized } = createAuthRefresh(api);

    const error = await rejectionOf(handleUnauthorized(failure));

    expect(error).toBe(failure);
    expect(refreshCalls).toBe(0);
  });

  it('does not refresh for a 401 from another API base URL', async () => {
    setAccessToken('old-token');
    let foreignRequests = 0;
    let refreshCalls = 0;
    server.use(
      http.get(`${FOREIGN_ORIGIN}/*`, () => {
        foreignRequests += 1;
        return unauthenticatedResponse('/x');
      }),
      refreshSucceeds(NEW_TOKEN, () => {
        refreshCalls += 1;
      }),
    );

    const error = await rejectionOf(api.get('/x', { baseURL: FOREIGN_ORIGIN }));

    expect(statusOf(error)).toBe(401);
    expect(foreignRequests).toBe(1);
    expect(refreshCalls).toBe(0);
  });

  it('re-sends a retried POST with the same JSON body', async () => {
    setAccessToken('old-token');
    const bodies: unknown[] = [];
    server.use(
      http.post(PING_URL, async ({ request }) => {
        bodies.push(await request.json());
        if (request.headers.get('authorization') === `Bearer ${NEW_TOKEN}`) {
          return HttpResponse.json({ ok: true });
        }
        return unauthenticatedResponse(PING_URL);
      }),
      refreshSucceeds(NEW_TOKEN),
    );

    const response = await api.post(PING_PATH, { company: 'Acme' });

    expect(response.data).toEqual({ ok: true });
    expect(bodies).toEqual([{ company: 'Acme' }, { company: 'Acme' }]);
  });
});

describe('refresh cooldown after a transient failure', () => {
  it('sends no refresh during the cooldown after a 503, and refreshes again after it', async () => {
    setAccessToken('old-token');
    const bothRejected = deferred();
    let oldTokenRequests = 0;
    let refreshCalls = 0;
    server.use(
      http.get(PING_URL, async ({ request }) => {
        if (request.headers.get('authorization') === `Bearer ${NEW_TOKEN}`) {
          return HttpResponse.json({ ok: true });
        }
        oldTokenRequests += 1;
        if (oldTokenRequests === 2) {
          bothRejected.resolve();
        }
        await bothRejected.promise;
        return unauthenticatedResponse(PING_URL);
      }),
      http.post(REFRESH_URL, () => {
        refreshCalls += 1;
        return unavailableResponse(REFRESH_URL);
      }),
    );

    const parallel = await Promise.all([
      rejectionOf(api.get(PING_PATH)),
      rejectionOf(api.get(PING_PATH)),
    ]);
    expect(parallel.map(statusOf)).toEqual([503, 503]);
    expect(refreshCalls).toBe(1);

    // During the cooldown the request fails with the failure that started it, not with its 401.
    const during = await rejectionOf(api.get(PING_PATH));
    expect(statusOf(during)).toBe(503);
    const direct = await rejectionOf(refreshAccessToken());
    expect(statusOf(direct)).toBe(503);
    expect(refreshCalls).toBe(1);

    advanceClock(DEFAULT_COOLDOWN_MS + 1);
    server.use(
      refreshSucceeds(NEW_TOKEN, () => {
        refreshCalls += 1;
      }),
    );
    const response = await api.get(PING_PATH);

    expect(response.data).toEqual({ ok: true });
    expect(refreshCalls).toBe(2);
  });

  it('waits for the retryAfterSeconds of a 429 refresh before refreshing again', async () => {
    setAccessToken('old-token');
    let refreshCalls = 0;
    server.use(
      http.get(PING_URL, ({ request }) => {
        if (request.headers.get('authorization') === `Bearer ${NEW_TOKEN}`) {
          return HttpResponse.json({ ok: true });
        }
        return unauthenticatedResponse(PING_URL);
      }),
      http.post(REFRESH_URL, () => {
        refreshCalls += 1;
        return problemResponse(429, 'rate-limited', REFRESH_URL, {
          retryAfterSeconds: 30,
        });
      }),
    );

    const first = await rejectionOf(api.get(PING_PATH));
    expect(statusOf(first)).toBe(429);

    advanceClock(DEFAULT_COOLDOWN_MS + 1);
    // During the cooldown the request fails with the 429 that started it, not with its 401.
    const during = await rejectionOf(api.get(PING_PATH));
    expect(statusOf(during)).toBe(429);
    expect(refreshCalls).toBe(1);

    advanceClock(25_000);
    server.use(
      refreshSucceeds(NEW_TOKEN, () => {
        refreshCalls += 1;
      }),
    );
    const response = await api.get(PING_PATH);

    expect(response.data).toEqual({ ok: true });
    expect(refreshCalls).toBe(2);
  });

  it('caps a huge retryAfterSeconds at 60 seconds, so a refresh is allowed again after that', async () => {
    setAccessToken('old-token');
    let refreshCalls = 0;
    server.use(
      http.get(PING_URL, ({ request }) => {
        if (request.headers.get('authorization') === `Bearer ${NEW_TOKEN}`) {
          return HttpResponse.json({ ok: true });
        }
        return unauthenticatedResponse(PING_URL);
      }),
      http.post(REFRESH_URL, () => {
        refreshCalls += 1;
        return problemResponse(429, 'rate-limited', REFRESH_URL, {
          retryAfterSeconds: 86_400,
        });
      }),
    );
    const first = await rejectionOf(api.get(PING_PATH));
    expect(statusOf(first)).toBe(429);

    advanceClock(59_000);
    const during = await rejectionOf(api.get(PING_PATH));
    expect(statusOf(during)).toBe(429);
    expect(refreshCalls).toBe(1);

    advanceClock(1_001);
    server.use(
      refreshSucceeds(NEW_TOKEN, () => {
        refreshCalls += 1;
      }),
    );
    const response = await api.get(PING_PATH);

    expect(response.data).toEqual({ ok: true });
    expect(refreshCalls).toBe(2);
  });
});

describe('refreshAccessToken', () => {
  it('stores the new access token in memory', async () => {
    let refreshCalls = 0;
    server.use(
      refreshSucceeds(FRESH_TOKEN, () => {
        refreshCalls += 1;
      }),
    );

    const token = await refreshAccessToken();

    expect(token).toBe(FRESH_TOKEN);
    expect(getAccessToken()).toBe(FRESH_TOKEN);
    expect(refreshCalls).toBe(1);
  });

  it('shares one refresh between two concurrent calls', async () => {
    let refreshCalls = 0;
    server.use(
      refreshSucceeds(FRESH_TOKEN, () => {
        refreshCalls += 1;
      }),
    );

    const tokens = await Promise.all([
      refreshAccessToken(),
      refreshAccessToken(),
    ]);

    expect(tokens).toEqual([FRESH_TOKEN, FRESH_TOKEN]);
    expect(refreshCalls).toBe(1);
  });

  it('starts a new refresh for a call made after the previous one settled', async () => {
    let refreshCalls = 0;
    const countRefresh = (): void => {
      refreshCalls += 1;
    };
    server.use(refreshSucceeds(TOKEN_1, countRefresh));
    await refreshAccessToken();

    server.use(refreshSucceeds(TOKEN_2, countRefresh));
    const token = await refreshAccessToken();

    expect(token).toBe(TOKEN_2);
    expect(getAccessToken()).toBe(TOKEN_2);
    expect(refreshCalls).toBe(2);
  });
});

describe('refresh while the token session ends', () => {
  it('does not store the token of a refresh that succeeds after the session ended', async () => {
    const release = deferred();
    server.use(
      http.post(REFRESH_URL, async () => {
        await release.promise;
        return HttpResponse.json({
          accessToken: LATE_TOKEN,
          tokenType: 'Bearer',
          expiresIn: 900,
        });
      }),
    );

    const pending = rejectionOf(refreshAccessToken());
    endTokenSession();
    release.resolve();

    expect(await pending).toBeInstanceOf(SessionEndedError);
    expect(getAccessToken()).toBeNull();
  });

  it('keeps a token set for a new session when the refresh of the old one is refused', async () => {
    const release = deferred();
    const refreshStarted = deferred();
    const sessionExpired = listenForSessionExpiry();
    server.use(
      http.get(PING_URL, () => unauthenticatedResponse(PING_URL)),
      http.post(REFRESH_URL, async () => {
        refreshStarted.resolve();
        await release.promise;
        return unauthenticatedResponse(REFRESH_URL);
      }),
    );

    const pending = rejectionOf(api.get(PING_PATH));
    await refreshStarted.promise;
    endTokenSession();
    setAccessToken('next-user-token');
    release.resolve();

    expect(await pending).toBeInstanceOf(SessionEndedError);
    expect(getAccessToken()).toBe('next-user-token');
    expect(sessionExpired).not.toHaveBeenCalled();
  });

  it('fails a 401 retry that waited on a refresh from an ended session, without retrying it', async () => {
    setAccessToken('old-token');
    const release = deferred();
    const refreshStarted = deferred();
    let pingRequests = 0;
    server.use(
      http.get(PING_URL, () => {
        pingRequests += 1;
        return unauthenticatedResponse(PING_URL);
      }),
      http.post(REFRESH_URL, async () => {
        refreshStarted.resolve();
        await release.promise;
        return HttpResponse.json({
          accessToken: LATE_TOKEN,
          tokenType: 'Bearer',
          expiresIn: 900,
        });
      }),
    );

    const pending = rejectionOf(api.get(PING_PATH));
    await refreshStarted.promise;
    endTokenSession();
    release.resolve();

    expect(await pending).toBeInstanceOf(SessionEndedError);
    expect(pingRequests).toBe(1);
    expect(getAccessToken()).toBeNull();
  });

  it('starts no cooldown from a transient failure of an ended session', async () => {
    const release = deferred();
    let refreshCalls = 0;
    server.use(
      http.post(REFRESH_URL, async () => {
        refreshCalls += 1;
        if (refreshCalls === 1) {
          await release.promise;
          return unavailableResponse(REFRESH_URL);
        }
        return HttpResponse.json({
          accessToken: FRESH_TOKEN,
          tokenType: 'Bearer',
          expiresIn: 900,
        });
      }),
    );

    const pending = rejectionOf(refreshAccessToken());
    endTokenSession();
    release.resolve();
    expect(await pending).toBeInstanceOf(SessionEndedError);

    const token = await refreshAccessToken();

    expect(token).toBe(FRESH_TOKEN);
    expect(refreshCalls).toBe(2);
  });

  it('does not share a refresh that started before the session ended with a newer session', async () => {
    const release = deferred();
    let refreshCalls = 0;
    server.use(
      http.post(REFRESH_URL, async () => {
        refreshCalls += 1;
        const call = refreshCalls;
        if (call === 1) {
          await release.promise;
        }
        return HttpResponse.json({
          accessToken: buildAccessToken(`token-${call}`),
          tokenType: 'Bearer',
          expiresIn: 900,
        });
      }),
    );

    const oldSession = rejectionOf(refreshAccessToken());
    endTokenSession();
    const newSession = await refreshAccessToken();
    release.resolve();

    expect(newSession).toBe(TOKEN_2);
    expect(await oldSession).toBeInstanceOf(SessionEndedError);
    expect(getAccessToken()).toBe(TOKEN_2);
    expect(refreshCalls).toBe(2);
  });
});

describe('whenRefreshSettled', () => {
  it('resolves once the refresh in flight has failed', async () => {
    const release = deferred();
    server.use(
      http.post(REFRESH_URL, async () => {
        await release.promise;
        return unavailableResponse(REFRESH_URL);
      }),
    );
    const failed = rejectionOf(refreshAccessToken());
    let settled = false;
    const waiting = whenRefreshSettled().then(() => {
      settled = true;
    });

    expect(settled).toBe(false);
    release.resolve();
    await waiting;

    expect(settled).toBe(true);
    expect(statusOf(await failed)).toBe(503);
  });

  it('resolves at once when no refresh is in flight', async () => {
    await expect(whenRefreshSettled()).resolves.toBeUndefined();
  });
});

describe('refresh cooldown after a token session ends', () => {
  it('does not hold a refresh of a new token session back with the cooldown of the ended one', async () => {
    let refreshCalls = 0;
    server.use(
      http.post(REFRESH_URL, () => {
        refreshCalls += 1;
        return unavailableResponse(REFRESH_URL);
      }),
    );
    await rejectionOf(refreshAccessToken());
    expect(refreshCalls).toBe(1);

    endTokenSession();
    server.use(
      refreshSucceeds(NEW_SESSION_TOKEN, () => {
        refreshCalls += 1;
      }),
    );
    const token = await refreshAccessToken();

    expect(token).toBe(NEW_SESSION_TOKEN);
    expect(refreshCalls).toBe(2);
  });
});

describe('refresh cooldown view', () => {
  it('reports a transient cooldown, which an explicit retry can skip', async () => {
    let clock = 5_000_000;
    server.use(http.post(REFRESH_URL, () => unavailableResponse(REFRESH_URL)));
    const auth = createAuthRefresh(api, { now: () => clock });
    await rejectionOf(auth.refreshAccessToken());

    expect(auth.refreshCooldown()).toEqual({
      until: clock + DEFAULT_COOLDOWN_MS,
      rateLimited: false,
    });
    auth.clearTransientCooldown();
    expect(auth.refreshCooldown()).toBeNull();
  });

  it('reports a rate limit, which an explicit retry cannot skip', async () => {
    let clock = 5_000_000;
    server.use(
      http.post(REFRESH_URL, () =>
        problemResponse(429, 'rate-limited', REFRESH_URL, {
          retryAfterSeconds: 30,
        }),
      ),
    );
    const auth = createAuthRefresh(api, { now: () => clock });
    await rejectionOf(auth.refreshAccessToken());

    expect(auth.refreshCooldown()).toEqual({
      until: clock + 30_000,
      rateLimited: true,
    });
    auth.clearTransientCooldown();
    expect(auth.refreshCooldown()).toEqual({
      until: clock + 30_000,
      rateLimited: true,
    });
    clock += 30_000;
    expect(auth.refreshCooldown()).toBeNull();
  });
});

describe('retry of a request from an ended token session', () => {
  it('is refused without a request when the request was sent in an earlier session', async () => {
    setAccessToken('old-token');
    let pingRequests = 0;
    server.use(
      http.get(PING_URL, () => {
        pingRequests += 1;
        return HttpResponse.json({ ok: true });
      }),
    );
    const { config } = await api.get(PING_PATH);
    // The session ends and a new token is in memory: a retry would carry the new token.
    setAccessToken(NEW_TOKEN);
    endTokenSession();
    const failure = new AxiosError(
      'Request failed with status code 401',
      'ERR_BAD_REQUEST',
      config,
      undefined,
      {
        status: 401,
        statusText: 'Unauthorized',
        headers: new AxiosHeaders(),
        config,
        data: undefined,
      },
    );
    const { handleUnauthorized } = createAuthRefresh(api);

    const outcome = await rejectionOf(handleUnauthorized(failure));

    expect(outcome).toBeInstanceOf(SessionEndedError);
    expect(pingRequests).toBe(1);
  });
});

describe('plain-text 429 answers of the refresh', () => {
  it('count as a rate limit that waits for the Retry-After seconds', async () => {
    const clock = 5_000_000;
    server.use(
      http.post(
        REFRESH_URL,
        () =>
          new HttpResponse('slow down', {
            status: 429,
            headers: { 'Retry-After': '30' },
          }),
      ),
    );
    const auth = createAuthRefresh(api, { now: () => clock });

    await rejectionOf(auth.refreshAccessToken());

    expect(auth.refreshCooldown()).toEqual({
      until: clock + 30_000,
      rateLimited: true,
    });
    auth.clearTransientCooldown();
    expect(auth.refreshCooldown()).not.toBeNull();
  });

  it('reads an HTTP date in Retry-After', async () => {
    const clock = 5_000_000;
    const retryAt = new Date(clock + 20_000).toUTCString();
    server.use(
      http.post(
        REFRESH_URL,
        () =>
          new HttpResponse('slow down', {
            status: 429,
            headers: { 'Retry-After': retryAt },
          }),
      ),
    );
    const auth = createAuthRefresh(api, { now: () => clock });

    await rejectionOf(auth.refreshAccessToken());

    expect(auth.refreshCooldown()).toEqual({
      until: clock + 20_000,
      rateLimited: true,
    });
  });
});

describe('Retry-After of a 429 without a wait in its body', () => {
  it('takes the wait from the Retry-After header before the default cooldown', async () => {
    const clock = 5_000_000;
    server.use(
      http.post(REFRESH_URL, () =>
        HttpResponse.json(
          {
            type: 'https://job-tracker.example/errors/rate-limited',
            title: 'Too many requests',
            status: 429,
            instance: REFRESH_URL,
            requestId: 'test-request-id',
          },
          {
            status: 429,
            headers: {
              'Content-Type': 'application/problem+json',
              'Retry-After': '30',
            },
          },
        ),
      ),
    );
    const auth = createAuthRefresh(api, { now: () => clock });

    await rejectionOf(auth.refreshAccessToken());

    expect(auth.refreshCooldown()).toEqual({
      until: clock + 30_000,
      rateLimited: true,
    });
  });
});

describe('the 60 second cap of a Retry-After header', () => {
  it('caps a header of 3600 seconds at 60 seconds', async () => {
    const clock = 5_000_000;
    server.use(
      http.post(
        REFRESH_URL,
        () =>
          new HttpResponse('slow down', {
            status: 429,
            headers: { 'Retry-After': '3600' },
          }),
      ),
    );
    const auth = createAuthRefresh(api, { now: () => clock });

    await rejectionOf(auth.refreshAccessToken());

    expect(auth.refreshCooldown()).toEqual({
      until: clock + 60_000,
      rateLimited: true,
    });
  });

  it('caps a far-future HTTP date at 60 seconds', async () => {
    const clock = 5_000_000;
    const farFuture = new Date(clock + 86_400_000).toUTCString();
    server.use(
      http.post(
        REFRESH_URL,
        () =>
          new HttpResponse('slow down', {
            status: 429,
            headers: { 'Retry-After': farFuture },
          }),
      ),
    );
    const auth = createAuthRefresh(api, { now: () => clock });

    await rejectionOf(auth.refreshAccessToken());

    expect(auth.refreshCooldown()).toEqual({
      until: clock + 60_000,
      rateLimited: true,
    });
  });
});

describe('cross-tab refresh lock', () => {
  afterEach(() => {
    uninstallLockManager();
    endLogout();
  });

  it('sends the refresh request while holding the refresh lock', async () => {
    const locks = new FakeLockManager();
    installLockManager(locks);
    const heldDuringRequest: boolean[] = [];
    server.use(
      refreshSucceeds(LOCKED_TOKEN, () => {
        heldDuringRequest.push(locks.isHeld(REFRESH_LOCK_NAME));
      }),
    );

    const token = await refreshAccessToken();

    expect(token).toBe(LOCKED_TOKEN);
    expect(locks.requestedNames).toEqual([REFRESH_LOCK_NAME]);
    expect(heldDuringRequest).toEqual([true]);
    expect(locks.isHeld(REFRESH_LOCK_NAME)).toBe(false);
  });

  it('shares one lock request and one refresh between two callers that wait for another tab', async () => {
    const locks = new FakeLockManager();
    installLockManager(locks);
    const releaseOtherTab = locks.holdFromOtherTab(REFRESH_LOCK_NAME);
    let refreshCalls = 0;
    server.use(
      refreshSucceeds(AFTER_WAIT_TOKEN, () => {
        refreshCalls += 1;
      }),
    );

    const pending = Promise.all([refreshAccessToken(), refreshAccessToken()]);
    releaseOtherTab();

    expect(await pending).toEqual([AFTER_WAIT_TOKEN, AFTER_WAIT_TOKEN]);
    // The first entry is the other tab's.
    expect(locks.requestedNames).toEqual([
      REFRESH_LOCK_NAME,
      REFRESH_LOCK_NAME,
    ]);
    expect(refreshCalls).toBe(1);
  });

  it('sends no refresh when the session ends while it waits for the lock', async () => {
    const locks = new FakeLockManager();
    installLockManager(locks);
    const releaseOtherTab = locks.holdFromOtherTab(REFRESH_LOCK_NAME);
    let refreshCalls = 0;
    server.use(
      refreshSucceeds(UNWANTED_TOKEN, () => {
        refreshCalls += 1;
      }),
    );

    const pending = rejectionOf(refreshAccessToken());
    endTokenSession();
    releaseOtherTab();

    expect(await pending).toBeInstanceOf(SessionEndedError);
    expect(refreshCalls).toBe(0);
    expect(getAccessToken()).toBeNull();
  });

  it('sends no refresh when a logout starts while it waits for the lock, and starts no cooldown', async () => {
    const locks = new FakeLockManager();
    installLockManager(locks);
    const releaseOtherTab = locks.holdFromOtherTab(REFRESH_LOCK_NAME);
    let refreshCalls = 0;
    server.use(
      refreshSucceeds(UNWANTED_TOKEN, () => {
        refreshCalls += 1;
      }),
    );
    const auth = createAuthRefresh(api);

    const pending = rejectionOf(auth.refreshAccessToken());
    beginLogout();
    releaseOtherTab();

    expect(await pending).toBeInstanceOf(SessionEndedError);
    expect(refreshCalls).toBe(0);
    expect(auth.refreshCooldown()).toBeNull();
  });

  it('still refreshes when the browser has no navigator.locks', async () => {
    expect('locks' in navigator).toBe(false);
    let refreshCalls = 0;
    server.use(
      refreshSucceeds(UNLOCKED_TOKEN, () => {
        refreshCalls += 1;
      }),
    );

    const token = await refreshAccessToken();

    expect(token).toBe(UNLOCKED_TOKEN);
    expect(refreshCalls).toBe(1);
  });

  it('refreshes once without the lock, and warns, when the lock manager refuses the request', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    installLockManager({
      request: () =>
        Promise.reject(new DOMException('Opaque origin', 'SecurityError')),
    });
    let refreshCalls = 0;
    server.use(
      refreshSucceeds(FALLBACK_TOKEN, () => {
        refreshCalls += 1;
      }),
    );

    const token = await refreshAccessToken();

    expect(token).toBe(FALLBACK_TOKEN);
    expect(refreshCalls).toBe(1);
    expect(warn).toHaveBeenCalledWith(
      'cross-tab lock unavailable, running without it',
      { lockName: REFRESH_LOCK_NAME, reason: 'SecurityError' },
    );
  });

  it('sends no refresh when the lock wait is aborted', async () => {
    installLockManager({
      request: () =>
        Promise.reject(new DOMException('Lock wait aborted', 'AbortError')),
    });
    let refreshCalls = 0;
    server.use(
      refreshSucceeds(UNWANTED_TOKEN, () => {
        refreshCalls += 1;
      }),
    );

    const error = await rejectionOf(refreshAccessToken());

    expect(error).toBeInstanceOf(DOMException);
    expect(refreshCalls).toBe(0);
  });

  it('does not send a refused refresh a second time without the lock', async () => {
    installLockManager(new FakeLockManager());
    let refreshCalls = 0;
    server.use(
      refreshFails(() => {
        refreshCalls += 1;
      }),
    );

    const error = await rejectionOf(refreshAccessToken());

    expect(statusOf(error)).toBe(401);
    expect(refreshCalls).toBe(1);
  });
});

describe('refreshed token of another user', () => {
  /** A second account that signed in with the shared refresh cookie in another tab. */
  const OTHER_USER_ID = '2d8e5b7a-9c41-4f3e-8a26-7b1d0c9e4f52';
  const SIGNED_IN_TOKEN = buildAccessToken('signed-in-token');
  const OTHER_USER_TOKEN = buildAccessToken('other-user-token', {
    sub: OTHER_USER_ID,
  });

  beforeEach(() => {
    // Every test starts without a known session user.
    endTokenSession();
  });

  afterEach(() => {
    uninstallLockManager();
  });

  it('is not stored: the refresh rejects with SessionEndedError, warns and ends the session', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const expired = listenForSessionExpiry();
    startTokenSession(SIGNED_IN_TOKEN);
    server.use(refreshSucceeds(OTHER_USER_TOKEN));

    const error = await rejectionOf(refreshAccessToken());

    expect(error).toBeInstanceOf(SessionEndedError);
    expect(getAccessToken()).toBeNull();
    expect(expired).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      'refreshed token belongs to another user, session ended',
      { endpoint: 'POST /auth/refresh' },
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain(OTHER_USER_ID);
  });

  it('does not retry the request whose 401 started the refresh', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => {});
    listenForSessionExpiry();
    startTokenSession(SIGNED_IN_TOKEN);
    let pingRequests = 0;
    server.use(
      http.get(PING_URL, () => {
        pingRequests += 1;
        return unauthenticatedResponse(PING_URL);
      }),
      refreshSucceeds(OTHER_USER_TOKEN),
    );

    const error = await rejectionOf(api.get(PING_PATH));

    expect(error).toBeInstanceOf(SessionEndedError);
    expect(pingRequests).toBe(1);
    expect(getAccessToken()).toBeNull();
  });

  it('is not stored when the other tab released the refresh lock after signing in as someone else', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => {});
    listenForSessionExpiry();
    const locks = new FakeLockManager();
    installLockManager(locks);
    startTokenSession(SIGNED_IN_TOKEN);
    const releaseOtherTab = locks.holdFromOtherTab(REFRESH_LOCK_NAME);
    server.use(refreshSucceeds(OTHER_USER_TOKEN));

    const pending = rejectionOf(refreshAccessToken());
    releaseOtherTab();

    expect(await pending).toBeInstanceOf(SessionEndedError);
    expect(getAccessToken()).toBeNull();
  });

  it('ties a session restored on page load to the user of its first refresh', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => {});
    listenForSessionExpiry();
    server.use(refreshSucceeds(FRESH_TOKEN));
    expect(await refreshAccessToken()).toBe(FRESH_TOKEN);

    server.use(refreshSucceeds(OTHER_USER_TOKEN));
    const error = await rejectionOf(refreshAccessToken());

    expect(error).toBeInstanceOf(SessionEndedError);
    expect(getAccessToken()).toBeNull();
  });

  it('treats a refreshed token without a user id as a contract break: a cooldown, nothing stored', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    startTokenSession(SIGNED_IN_TOKEN);
    server.use(refreshSucceeds('opaque-token'));
    const auth = createAuthRefresh(api);

    const error = await rejectionOf(auth.refreshAccessToken());

    expect(error).toBeInstanceOf(ContractError);
    expect(getAccessToken()).toBe(SIGNED_IN_TOKEN);
    expect(auth.refreshCooldown()).not.toBeNull();
  });
});
