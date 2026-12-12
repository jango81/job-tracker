import axios, { type AxiosError } from 'axios';
import { delay, http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  refreshSucceeds,
  unauthenticatedResponse,
} from '../../../test/msw/handlers/auth';
import { server } from '../../../test/msw/server';
import { api } from './client';
import { toErrorLogContext } from './error-log-context';
import { isNetworkFailure } from './problem-details';
import { SessionEndedError } from './session-ended-error';
import { endTokenSession, setAccessToken } from './token-store';
import { buildAccessToken } from '../../../test/access-token';

const FRESH_TOKEN = buildAccessToken('fresh-token');
const TOKEN = buildAccessToken('token');

const PING_URL = '/api/v1/ping';

/** Checks that an unknown error is an AxiosError, and narrows its type for the rest of the test. */
function assertAxiosError(error: unknown): asserts error is AxiosError {
  expect(axios.isAxiosError(error)).toBe(true);
}

afterEach(() => {
  setAccessToken(null);
});

/** Registers a handler that records the Authorization header of every request. */
function recordAuthorizationHeaders(): Array<string | null> {
  const seen: Array<string | null> = [];
  server.use(
    http.get(PING_URL, ({ request }) => {
      seen.push(request.headers.get('authorization'));
      return HttpResponse.json({ ok: true });
    }),
  );
  return seen;
}

/** Resolves once the handler has been called, so a test can act on a request in flight. */
function requestStartedSignal(): {
  started: Promise<void>;
  markStarted: () => void;
} {
  let markStarted: () => void = () => {};
  const started = new Promise<void>((resolve) => {
    markStarted = resolve;
  });
  return { started, markStarted };
}

describe('api client', () => {
  it('sends the access token from memory as a bearer header', async () => {
    const seen = recordAuthorizationHeaders();
    setAccessToken('access-token-1');

    await api.get('/ping');

    expect(seen).toEqual(['Bearer access-token-1']);
  });

  it('sends no authorization header while no token is set', async () => {
    const seen = recordAuthorizationHeaders();

    await api.get('/ping');

    expect(seen).toEqual([null]);
  });

  it('uses a token set after the client was loaded on the next request', async () => {
    const seen = recordAuthorizationHeaders();
    await api.get('/ping');

    setAccessToken('access-token-2');
    await api.get('/ping');

    expect(seen).toEqual([null, 'Bearer access-token-2']);
  });

  it('aborts a request in flight when its signal is aborted', async () => {
    const { started, markStarted } = requestStartedSignal();
    server.use(
      http.get(PING_URL, async () => {
        markStarted();
        await delay('infinite');
        return HttpResponse.json({ ok: true });
      }),
    );
    const controller = new AbortController();

    const request = api.get('/ping', { signal: controller.signal });
    await started;
    controller.abort();
    const error: unknown = await request.catch((reason: unknown) => reason);

    expect(axios.isCancel(error)).toBe(true);
  });

  it('rejects a request whose signal is already aborted without calling the server', async () => {
    let serverCalls = 0;
    server.use(
      http.get(PING_URL, () => {
        serverCalls += 1;
        return HttpResponse.json({ ok: true });
      }),
    );
    const controller = new AbortController();
    controller.abort();

    const error: unknown = await api
      .get('/ping', { signal: controller.signal })
      .catch((reason: unknown) => reason);

    expect(axios.isCancel(error)).toBe(true);
    expect(serverCalls).toBe(0);
  });
});

const FOREIGN_ORIGIN = 'https://other.example';

describe('api client with absolute URLs', () => {
  it.each([
    ['an absolute URL', `${FOREIGN_ORIGIN}/x`],
    ['a protocol-relative URL', '//other.example/x'],
    ['a backslash-relative URL', '/\\other.example/x'],
  ])(
    'never sends a request to another host with the token for %s',
    async (_label, url) => {
      const foreignRequests: Array<string | null> = [];
      const sameOriginRequests: Array<{
        origin: string;
        pathname: string;
        authorization: string | null;
      }> = [];
      server.use(
        http.get(`${FOREIGN_ORIGIN}/*`, ({ request }) => {
          foreignRequests.push(request.headers.get('authorization'));
          return HttpResponse.json({ ok: true });
        }),
        http.get('/api/v1/*', ({ request }) => {
          const requested = new URL(request.url);
          sameOriginRequests.push({
            origin: requested.origin,
            pathname: requested.pathname,
            authorization: request.headers.get('authorization'),
          });
          return HttpResponse.json({ ok: true });
        }),
      );
      setAccessToken('access-token-3');

      await api.get(url);

      expect(foreignRequests).toEqual([]);
      expect(sameOriginRequests).toEqual([
        {
          origin: window.location.origin,
          pathname: expect.stringMatching(/^\/api\/v1\//),
          authorization: null,
        },
      ]);
    },
  );
});

describe('api client with another base URL', () => {
  it('sends no access token to a request whose base URL is another origin', async () => {
    const foreignAuthorizations: Array<string | null> = [];
    server.use(
      http.get(`${FOREIGN_ORIGIN}/*`, ({ request }) => {
        foreignAuthorizations.push(request.headers.get('authorization'));
        return HttpResponse.json({ ok: true });
      }),
    );
    setAccessToken('access-token-4');

    await api.get('/x', { baseURL: FOREIGN_ORIGIN });

    expect(foreignAuthorizations).toEqual([null]);
  });
});

/** Resolves when `resolve` is called; a test holds a response until it decides. */
function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('answers of an ended token session', () => {
  it('refuses a 401 of a request sent before the session ended: no refresh, no retry with the new token', async () => {
    setAccessToken('old-token');
    const sent = deferred();
    const release = deferred();
    let pingRequests = 0;
    let refreshRequests = 0;
    server.use(
      http.get(PING_URL, async () => {
        pingRequests += 1;
        if (pingRequests === 1) {
          sent.resolve();
          await release.promise;
          return unauthenticatedResponse(PING_URL);
        }
        return HttpResponse.json({ ok: true });
      }),
      refreshSucceeds(FRESH_TOKEN, () => {
        refreshRequests += 1;
      }),
    );

    const pending: Promise<unknown> = api
      .get('/ping')
      .catch((reason: unknown) => reason);
    await sent.promise;
    endTokenSession();
    setAccessToken('new-token');
    release.resolve();

    expect(await pending).toBeInstanceOf(SessionEndedError);
    expect(pingRequests).toBe(1);
    expect(refreshRequests).toBe(0);
  });

  it('does not deliver a 200 answer of a request sent before the session ended', async () => {
    setAccessToken('old-token');
    const sent = deferred();
    const release = deferred();
    server.use(
      http.get(PING_URL, async () => {
        sent.resolve();
        await release.promise;
        return HttpResponse.json({ ok: true });
      }),
    );

    const pending: Promise<unknown> = api.get('/ping').then(
      (response) => response.data,
      (reason: unknown) => reason,
    );
    await sent.promise;
    endTokenSession();
    release.resolve();

    expect(await pending).toBeInstanceOf(SessionEndedError);
  });
});

/**
 * True when `secret` can be reached from `value` by walking its properties, the way an error
 * tracker or a debugger would. Unlike `JSON.stringify`, it looks into `Request` and `Headers`
 * objects, whose headers do not serialize.
 */
function holdsSecret(
  value: unknown,
  secret: string,
  seen = new Set<unknown>(),
): boolean {
  if (typeof value === 'string') {
    return value.includes(secret);
  }
  if (typeof value !== 'object' || value === null || seen.has(value)) {
    return false;
  }
  seen.add(value);
  if (value instanceof Headers) {
    return [...value.values()].some((header) => header.includes(secret));
  }
  if (value instanceof Request) {
    return (
      holdsSecret(value.headers, secret, seen) || value.url.includes(secret)
    );
  }
  return Reflect.ownKeys(value).some((key) =>
    holdsSecret(Reflect.get(value, key), secret, seen),
  );
}

describe('failed requests keep no secrets', () => {
  it.each([
    [
      'a 500 with a text body',
      () => HttpResponse.text('upstream down', { status: 500 }),
    ],
    ['a network error', () => HttpResponse.error()],
  ])(
    'keeps neither the bearer token nor the body in %s',
    async (_label, respond) => {
      setAccessToken('secret-bearer');
      server.use(http.post(PING_URL, respond));

      const error: unknown = await api
        .post('/ping', { notes: 'secret-notes' })
        .catch((reason: unknown) => reason);

      assertAxiosError(error);
      expect(holdsSecret(error, 'secret-bearer')).toBe(false);
      const serialized = JSON.stringify(error);
      expect(serialized).not.toContain('secret-bearer');
      expect(serialized).not.toContain('secret-notes');
      expect(JSON.stringify(error.config)).not.toContain('secret-notes');
      // The log context still gets what it needs.
      expect(toErrorLogContext(error)).toMatchObject({
        errorName: 'AxiosError',
        method: 'POST',
        route: '/ping',
      });
    },
  );
});

describe('failed request objects', () => {
  it('drops the underlying request object of a request that got no answer', async () => {
    server.use(http.get(PING_URL, () => HttpResponse.error()));

    const error: unknown = await api
      .get('/ping')
      .catch((reason: unknown) => reason);

    assertAxiosError(error);
    expect(error.request).toBeUndefined();
  });
});

describe('request timeout', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('fails a request that never answers as a connection failure after 15 seconds, keeping no bearer', async () => {
    vi.useFakeTimers();
    setAccessToken('secret-bearer');
    server.use(
      http.get(PING_URL, async () => {
        await delay('infinite');
        return HttpResponse.json({ ok: true });
      }),
    );
    let settled = false;
    const pending = api.get('/ping').then(
      () => {
        settled = true;
      },
      (error: unknown) => {
        settled = true;
        return error;
      },
    );

    await vi.advanceTimersByTimeAsync(14_999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    const error = await pending;
    assertAxiosError(error);
    expect(isNetworkFailure(error)).toBe(true);
    expect(error.code).toBe('ETIMEDOUT');
    expect(holdsSecret(error, 'secret-bearer')).toBe(false);
  });

  it('gives up after a shorter timeout when the request asks for one', async () => {
    vi.useFakeTimers();
    server.use(
      http.get(PING_URL, async () => {
        await delay('infinite');
        return HttpResponse.json({ ok: true });
      }),
    );
    const pending = api
      .get('/ping', { timeout: 1_000 })
      .catch((error: unknown) => error);

    await vi.advanceTimersByTimeAsync(1_000);

    expect(isNetworkFailure(await pending)).toBe(true);
  });
});

describe('cookies', () => {
  it('sends requests with same-origin credentials, so the refresh cookie goes along', async () => {
    let credentials: RequestCredentials | undefined;
    server.use(
      refreshSucceeds(TOKEN, (request) => {
        credentials = request.credentials;
      }),
    );

    await api.post('/auth/refresh');

    expect(credentials).toBe('same-origin');
  });
});
