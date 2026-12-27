import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildUser,
  loginSucceeds,
  meReturns,
  registerSucceeds,
} from '../../../../test/msw/handlers/auth';
import { server } from '../../../../test/msw/server';
import { buildAccessToken } from '../../../../test/access-token';
import { getAccessToken, isNetworkFailure, setAccessToken } from '@/shared/api';
import { useAuthenticate, type AuthMode } from './useAuthenticate';

const LIVE_URL = '/api/v1/health/live';
const CREDENTIALS = { email: 'jane.doe@example.com', password: 'password1' };
const TOKEN = buildAccessToken('access-token-from-login');

/** The requests of one sign-in or sign-up, in the order they reached the server. */
let order: string[] = [];

function serveAuth(): void {
  server.use(
    loginSucceeds(TOKEN, () => {
      order.push('login');
    }),
    registerSucceeds(TOKEN, () => {
      order.push('register');
    }),
    meReturns(buildUser(), () => {
      order.push('me');
    }),
  );
}

function serveHealth(...answers: Array<() => Response>): void {
  let index = 0;
  server.use(
    http.get(LIVE_URL, () => {
      order.push('health');
      const answer = answers[Math.min(index, answers.length - 1)];
      index += 1;
      if (answer === undefined) {
        throw new Error('serveHealth needs at least one answer');
      }
      return answer();
    }),
  );
}

const live = (): Response => HttpResponse.json({ status: 'ok' });
const html = (): Response => HttpResponse.html('<!doctype html><html></html>');

function renderAuthenticate(mode: AuthMode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function wrapper({ children }: { children: ReactNode }) {
    return createElement(
      QueryClientProvider,
      { client: queryClient },
      children,
    );
  }
  return renderHook(() => useAuthenticate(mode), { wrapper });
}

beforeEach(() => {
  order = [];
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  setAccessToken(null);
});

describe('useAuthenticate with the build flag off', () => {
  it('signs in without any health request', async () => {
    vi.stubEnv('VITE_API_COLD_START', 'false');
    serveAuth();
    serveHealth(live);
    const { result } = renderAuthenticate('sign-in');

    await act(async () => {
      await result.current.mutateAsync(CREDENTIALS);
    });

    expect(order).toEqual(['login', 'me']);
  });
});

describe('useAuthenticate with the build flag on', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_COLD_START', 'true');
  });

  it('checks the API is live before the sign-in request', async () => {
    serveAuth();
    serveHealth(live);
    const { result } = renderAuthenticate('sign-in');

    await act(async () => {
      await result.current.mutateAsync(CREDENTIALS);
    });

    expect(order).toEqual(['health', 'login', 'me']);
  });

  it('checks the API is live before the sign-up request', async () => {
    serveAuth();
    serveHealth(live);
    const { result } = renderAuthenticate('sign-up');

    await act(async () => {
      await result.current.mutateAsync(CREDENTIALS);
    });

    expect(order).toEqual(['health', 'register', 'me']);
  });

  it('waits through a HTML answer of the waking host before it sends the credentials', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    serveAuth();
    serveHealth(html, live);
    const { result } = renderAuthenticate('sign-in');

    const pending = result.current.mutateAsync(CREDENTIALS);
    await vi.advanceTimersByTimeAsync(3_000);

    await expect(pending).resolves.toMatchObject({ email: CREDENTIALS.email });
    expect(order).toEqual(['health', 'health', 'login', 'me']);
  });

  it('sends no credentials when the wait fails, and reports the failure', async () => {
    serveAuth();
    serveHealth(() => HttpResponse.error());
    const { result } = renderAuthenticate('sign-in');

    const error = await act(async () =>
      result.current.mutateAsync(CREDENTIALS).then(
        () => null,
        (reason: unknown) => reason,
      ),
    );

    expect(isNetworkFailure(error)).toBe(true);
    expect(order).toEqual(['health']);
    expect(getAccessToken()).toBeNull();
  });

  it('sends no sign-up when the wait fails', async () => {
    serveAuth();
    serveHealth(() => HttpResponse.error());
    const { result } = renderAuthenticate('sign-up');

    await act(async () => {
      await result.current.mutateAsync(CREDENTIALS).catch(() => undefined);
    });

    expect(order).toEqual(['health']);
  });
});
