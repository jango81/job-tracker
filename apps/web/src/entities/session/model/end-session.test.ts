import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { server } from '../../../../test/msw/server';
import {
  ME_URL,
  REFRESH_URL,
  buildUser,
} from '../../../../test/msw/handlers/auth';
import {
  SessionEndedError,
  getAccessToken,
  refreshAccessToken,
  setAccessToken,
} from '@/shared/api';
import { sessionKeys } from '../api/session.keys';
import { useMe } from '../api/use-me';
import { readUserStorage, writeUserStorage } from '@/shared/lib';
import { endSession } from './end-session';
import { buildAccessToken } from '../../../../test/access-token';
import {
  FakeBroadcastChannel,
  flushChannelMessages,
} from '../../../../test/fake-broadcast-channel';
import { SESSION_CHANNEL_NAME } from './session-broadcast';

const RESTORED_TOKEN = buildAccessToken('restored-token');

afterEach(() => {
  setAccessToken(null);
});

describe('endSession', () => {
  it('clears the access token from memory', () => {
    setAccessToken('token-in-memory');

    endSession(new QueryClient());

    expect(getAccessToken()).toBeNull();
  });

  it('removes every other cached query, so the next user sees no earlier data', () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['board'], { columns: [] });
    queryClient.setQueryData(['application', 'app-1'], { company: 'Acme' });

    endSession(queryClient);

    expect(queryClient.getQueryData(['board'])).toBeUndefined();
    expect(queryClient.getQueryData(['application', 'app-1'])).toBeUndefined();
  });

  it('removes every cached mutation', async () => {
    const queryClient = new QueryClient();
    const mutation = queryClient
      .getMutationCache()
      .build(queryClient, { mutationFn: () => Promise.resolve('saved') });
    await mutation.execute(undefined);
    expect(queryClient.getMutationCache().getAll()).toHaveLength(1);

    endSession(queryClient);

    expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
  });

  it('records the session as anonymous', () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(sessionKeys.me(), buildUser());

    endSession(queryClient);

    expect(queryClient.getQueryData(sessionKeys.me())).toBeNull();
  });

  it('turns a mounted useMe anonymous without navigation or a re-render trigger', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(sessionKeys.me(), buildUser());
    function wrapper({ children }: { children: ReactNode }) {
      return createElement(
        QueryClientProvider,
        { client: queryClient },
        children,
      );
    }
    const { result } = renderHook(() => useMe(), { wrapper });
    expect(result.current.status).toBe('authenticated');

    act(() => {
      endSession(queryClient);
    });

    await waitFor(() => {
      expect(result.current.status).toBe('anonymous');
    });
  });

  it('stays anonymous when an /auth/me still in flight answers after the session ended', async () => {
    setAccessToken('token-in-memory');
    const requestStarted = deferredSignal();
    const releaseResponse = deferredSignal();
    let answered = false;
    server.use(
      http.get(ME_URL, async () => {
        requestStarted.resolve();
        await releaseResponse.promise;
        answered = true;
        return HttpResponse.json(buildUser());
      }),
    );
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
    const { result } = renderHook(() => useMe(), { wrapper });
    await requestStarted.promise;
    expect(result.current.status).toBe('pending');

    act(() => {
      endSession(queryClient);
    });
    releaseResponse.resolve();
    await waitFor(() => {
      expect(answered).toBe(true);
    });
    await act(async () => {});

    expect(queryClient.getQueryData(sessionKeys.me())).toBeNull();
    expect(result.current.status).toBe('anonymous');
  });

  it('does not restore the token when a refresh in flight answers after the session ended', async () => {
    setAccessToken('token-in-memory');
    const requestStarted = deferredSignal();
    const releaseResponse = deferredSignal();
    server.use(
      http.post(REFRESH_URL, async () => {
        requestStarted.resolve();
        await releaseResponse.promise;
        return HttpResponse.json({
          accessToken: RESTORED_TOKEN,
          tokenType: 'Bearer',
          expiresIn: 900,
        });
      }),
    );
    const pending = refreshAccessToken().catch((error: unknown) => error);
    await requestStarted.promise;

    endSession(new QueryClient());
    releaseResponse.resolve();

    expect(await pending).toBeInstanceOf(SessionEndedError);
    expect(getAccessToken()).toBeNull();
  });
});

/** Resolves when `resolve` is called; a test waits on it to order the steps of a request. */
function deferredSignal(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('the signed-out flag', () => {
  it('is set by a sign-out and kept without a garbage collection timer', () => {
    const queryClient = new QueryClient();

    endSession(queryClient, { reason: 'signed-out' });

    expect(queryClient.getQueryData(sessionKeys.signedOut())).toBe(true);
    expect(
      queryClient.getQueryCache().find({ queryKey: sessionKeys.signedOut() })
        ?.options.gcTime,
    ).toBe(Infinity);
  });

  it('is removed by an expiry, even when a sign-out left it', () => {
    const queryClient = new QueryClient();
    endSession(queryClient, { reason: 'signed-out' });

    endSession(queryClient);

    expect(queryClient.getQueryData(sessionKeys.signedOut())).toBeUndefined();
  });

  it('is set when the session ended in another tab', () => {
    const queryClient = new QueryClient();

    endSession(queryClient, { reason: 'ended-elsewhere' });

    expect(queryClient.getQueryData(sessionKeys.signedOut())).toBe(true);
  });
});

describe('announcing the end to other tabs', () => {
  /** Another tab listening on the session channel. */
  function otherTab(): unknown[] {
    const channel = new FakeBroadcastChannel(SESSION_CHANNEL_NAME);
    const received: unknown[] = [];
    channel.onmessage = (event) => {
      received.push(event.data);
    };
    return received;
  }

  function signedInClient(): QueryClient {
    const queryClient = new QueryClient();
    queryClient.setQueryData(sessionKeys.me(), buildUser());
    return queryClient;
  }

  it('tells other tabs which user signed out', async () => {
    const received = otherTab();

    endSession(signedInClient(), { reason: 'signed-out' });
    await flushChannelMessages();

    expect(received).toEqual([
      { v: 1, type: 'signed-out', userId: buildUser().id },
    ]);
  });

  it.each(['expired', 'ended-elsewhere'] as const)(
    'announces nothing when the session %s',
    async (reason) => {
      const received = otherTab();

      endSession(signedInClient(), { reason });
      await flushChannelMessages();

      expect(received).toEqual([]);
    },
  );

  it('announces nothing for a sign-out when no user was loaded', async () => {
    const received = otherTab();

    endSession(new QueryClient(), { reason: 'signed-out' });
    await flushChannelMessages();

    expect(received).toEqual([]);
  });
});

describe('endSession and the values this tab kept for the user', () => {
  const USER_ID = '2f3c1d2e-8a4b-4c5d-9e6f-7a8b9c0d1e2f';

  it.each([
    ['a sign-out', 'signed-out'],
    ['a session that ended in another tab', 'ended-elsewhere'],
    ['an expired session', 'expired'],
  ] as const)('removes them on %s', (_name, reason) => {
    writeUserStorage('notes', USER_ID, '["lumo"]');

    endSession(new QueryClient(), { reason });

    expect(readUserStorage('notes', USER_ID)).toBeNull();
  });
});
