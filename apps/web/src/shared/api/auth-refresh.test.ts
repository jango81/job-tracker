import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import { server } from '../../../test/msw/server';
import {
  ME_URL,
  REFRESH_URL,
  refreshFails,
  refreshSucceeds,
  unauthenticatedResponse,
} from '../../../test/msw/handlers/auth';
import { api, refreshAccessToken } from './client';
import { ProblemDetailsError } from './problem-details';
import { onSessionExpired } from './session-events';
import { getAccessToken, setAccessToken } from './token-store';

const PING_PATH = '/ping';
const PING_URL = `/api/v1${PING_PATH}`;
const LOGIN_URL = '/api/v1/auth/login';

const unsubscribers: Array<() => void> = [];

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

/** Resolves when `resolve` is called; a test uses it to hold a response until it decides. */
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

describe('auth refresh on 401', () => {
  it('refreshes once and retries the request with the new token', async () => {
    setAccessToken('old-token');
    const pingAuthorizations: Array<string | null> = [];
    let refreshCalls = 0;
    server.use(
      http.get(PING_URL, ({ request }) => {
        const authorization = request.headers.get('authorization');
        pingAuthorizations.push(authorization);
        if (authorization === 'Bearer new-token') {
          return HttpResponse.json({ ok: true });
        }
        return unauthenticatedResponse(PING_PATH);
      }),
      refreshSucceeds('new-token', () => {
        refreshCalls += 1;
      }),
    );

    const response = await api.get(PING_PATH);

    expect(response.data).toEqual({ ok: true });
    expect(refreshCalls).toBe(1);
    expect(pingAuthorizations).toEqual([
      'Bearer old-token',
      'Bearer new-token',
    ]);
    expect(getAccessToken()).toBe('new-token');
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
        if (authorization === 'Bearer new-token') {
          return HttpResponse.json({ ok: true });
        }
        oldTokenRequests += 1;
        if (oldTokenRequests === 2) {
          bothRejected.resolve();
        }
        await bothRejected.promise;
        return unauthenticatedResponse(PING_PATH);
      }),
      refreshSucceeds('new-token', () => {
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
        return unauthenticatedResponse(PING_PATH);
      }),
      refreshSucceeds('new-token', () => {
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
    ['GET', ME_URL],
    ['POST', LOGIN_URL],
  ] as const)(
    'does not refresh or retry a 401 from %s %s',
    async (method, url) => {
      setAccessToken('old-token');
      let requests = 0;
      let refreshCalls = 0;
      server.use(
        http.all(url, () => {
          requests += 1;
          return unauthenticatedResponse(url.replace('/api/v1', ''));
        }),
        refreshSucceeds('new-token', () => {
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

  it('rejects with the original 401 and ends the session when the refresh is refused', async () => {
    setAccessToken('old-token');
    const sessionExpired = listenForSessionExpiry();
    let refreshCalls = 0;
    server.use(
      http.get(PING_URL, () => unauthenticatedResponse(PING_PATH)),
      refreshFails(() => {
        refreshCalls += 1;
      }),
    );

    const error = await rejectionOf(api.get(PING_PATH));

    expect(error).toBeInstanceOf(ProblemDetailsError);
    expect(error).toMatchObject({
      problem: { status: 401, instance: PING_PATH },
    });
    expect(refreshCalls).toBe(1);
    expect(getAccessToken()).toBeNull();
    expect(sessionExpired).toHaveBeenCalledTimes(1);
  });

  it('keeps the token and rethrows the refresh error when the refresh is unavailable', async () => {
    setAccessToken('old-token');
    const sessionExpired = listenForSessionExpiry();
    server.use(
      http.get(PING_URL, () => unauthenticatedResponse(PING_PATH)),
      http.post(REFRESH_URL, () =>
        HttpResponse.json(
          {
            type: 'https://job-tracker.example/errors/service-unavailable',
            title: 'Service unavailable',
            status: 503,
            instance: REFRESH_URL,
            requestId: 'test-request-id',
          },
          {
            status: 503,
            headers: { 'Content-Type': 'application/problem+json' },
          },
        ),
      ),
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
      http.get(PING_URL, () => unauthenticatedResponse(PING_PATH)),
      http.post(REFRESH_URL, () => HttpResponse.error()),
    );

    const error = await rejectionOf(api.get(PING_PATH));

    expect(error).not.toBeInstanceOf(ProblemDetailsError);
    expect(error).toBeDefined();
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
        return HttpResponse.json(
          {
            type: 'https://job-tracker.example/errors/internal-error',
            title: 'Internal error',
            status: 500,
            instance: PING_PATH,
            requestId: 'test-request-id',
          },
          {
            status: 500,
            headers: { 'Content-Type': 'application/problem+json' },
          },
        );
      }),
      refreshSucceeds('new-token', () => {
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
        if (authorization === 'Bearer new-token') {
          return HttpResponse.json({ ok: true });
        }
        // Another request refreshed the token while this one was in flight.
        setAccessToken('new-token');
        return unauthenticatedResponse(PING_PATH);
      }),
      refreshSucceeds('unused-token', () => {
        refreshCalls += 1;
      }),
    );

    const response = await api.get(PING_PATH);

    expect(response.data).toEqual({ ok: true });
    expect(pingAuthorizations).toEqual([
      'Bearer old-token',
      'Bearer new-token',
    ]);
    expect(refreshCalls).toBe(0);
    expect(getAccessToken()).toBe('new-token');
  });
});

describe('refreshAccessToken', () => {
  it('stores the new access token in memory', async () => {
    let refreshCalls = 0;
    server.use(
      refreshSucceeds('fresh-token', () => {
        refreshCalls += 1;
      }),
    );

    const token = await refreshAccessToken();

    expect(token).toBe('fresh-token');
    expect(getAccessToken()).toBe('fresh-token');
    expect(refreshCalls).toBe(1);
  });

  it('shares one refresh between two concurrent calls', async () => {
    let refreshCalls = 0;
    server.use(
      refreshSucceeds('fresh-token', () => {
        refreshCalls += 1;
      }),
    );

    const tokens = await Promise.all([
      refreshAccessToken(),
      refreshAccessToken(),
    ]);

    expect(tokens).toEqual(['fresh-token', 'fresh-token']);
    expect(refreshCalls).toBe(1);
  });

  it('starts a new refresh for a call made after the previous one settled', async () => {
    let refreshCalls = 0;
    const countRefresh = (): void => {
      refreshCalls += 1;
    };
    server.use(refreshSucceeds('token-1', countRefresh));
    await refreshAccessToken();

    server.use(refreshSucceeds('token-2', countRefresh));
    const token = await refreshAccessToken();

    expect(token).toBe('token-2');
    expect(getAccessToken()).toBe('token-2');
    expect(refreshCalls).toBe(2);
  });
});
