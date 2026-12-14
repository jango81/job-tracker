import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { readUserStorage, writeUserStorage } from '@/shared/lib';
import {
  ME_URL,
  buildUser,
  meReturns,
} from '../../../../test/msw/handlers/auth';
import { server } from '../../../../test/msw/server';
import { authenticateMutationKey, sessionKeys } from '../api/session.keys';
import { useMe } from '../api/use-me';
import { endSession } from './end-session';
import { startSession } from './start-session';
import {
  FakeBroadcastChannel,
  flushChannelMessages,
} from '../../../../test/fake-broadcast-channel';
import { SESSION_CHANNEL_NAME } from './session-broadcast';

function renderSession(queryClient: QueryClient) {
  function wrapper({ children }: { children: ReactNode }) {
    return createElement(
      QueryClientProvider,
      { client: queryClient },
      children,
    );
  }
  return renderHook(() => useMe(), { wrapper });
}

describe('startSession', () => {
  it('turns a mounted useMe that was anonymous into the signed-in user, without a request', async () => {
    const user = buildUser();
    let meRequests = 0;
    server.use(
      meReturns(user, () => {
        meRequests += 1;
      }),
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(sessionKeys.me(), null);
    const { result } = renderSession(queryClient);
    expect(result.current.status).toBe('anonymous');

    act(() => {
      startSession(queryClient, user);
    });

    await waitFor(() => {
      expect(result.current).toEqual({ status: 'authenticated', user });
    });
    expect(meRequests).toBe(0);
    expect(queryClient.getQueryData(sessionKeys.me())).toEqual(user);
  });

  it('removes queries and mutations left from an earlier session', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['board'], { columns: [] });
    queryClient.setQueryData(['application', 'app-1'], { company: 'Acme' });
    const mutation = queryClient
      .getMutationCache()
      .build(queryClient, { mutationFn: () => Promise.resolve('saved') });
    await mutation.execute(undefined);
    expect(queryClient.getMutationCache().getAll()).toHaveLength(1);

    startSession(queryClient, buildUser());

    expect(queryClient.getQueryData(['board'])).toBeUndefined();
    expect(queryClient.getQueryData(['application', 'app-1'])).toBeUndefined();
    expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
  });

  it('keeps a pending /auth/me from overwriting the new user', async () => {
    let answerMe: () => void = () => {};
    const meAnswered = new Promise<void>((resolve) => {
      answerMe = resolve;
    });
    const newUser = buildUser({ email: 'new.user@example.com' });
    const staleUser = buildUser({ email: 'stale.user@example.com' });
    server.use(
      // The anonymous start is still waiting for the server when sign-in finishes.
      http.get(ME_URL, async () => {
        await meAnswered;
        return HttpResponse.json(staleUser);
      }),
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const { result } = renderSession(queryClient);
    await waitFor(() => {
      expect(result.current.status).toBe('pending');
    });

    act(() => {
      startSession(queryClient, newUser);
    });
    answerMe();
    await act(async () => {});

    expect(queryClient.getQueryData(sessionKeys.me())).toEqual(newUser);
  });

  it('removes a sign-in that already failed and keeps the one that is still running', async () => {
    const queryClient = new QueryClient();
    const cache = queryClient.getMutationCache();
    const failedSignIn = cache.build(queryClient, {
      mutationKey: authenticateMutationKey,
      mutationFn: () => Promise.reject(new Error('Invalid credentials')),
    });
    const pendingSignIn = cache.build(queryClient, {
      mutationKey: authenticateMutationKey,
      mutationFn: () => new Promise<string>(() => {}),
    });
    await failedSignIn.execute(undefined).catch(() => undefined);
    void pendingSignIn.execute(undefined);
    expect(failedSignIn.state.status).toBe('error');
    expect(pendingSignIn.state.status).toBe('pending');

    startSession(queryClient, buildUser());

    expect(cache.getAll()).toHaveLength(1);
    expect(cache.getAll()[0]).toBe(pendingSignIn);
  });

  it('keeps the sign-in that is still running and removes other pending mutations', () => {
    const queryClient = new QueryClient();
    const cache = queryClient.getMutationCache();
    const signIn = cache.build(queryClient, {
      mutationKey: authenticateMutationKey,
      mutationFn: () => new Promise<string>(() => {}),
    });
    const move = cache.build(queryClient, {
      mutationKey: ['move-application'],
      mutationFn: () => new Promise<string>(() => {}),
    });
    void signIn.execute(undefined);
    void move.execute(undefined);

    startSession(queryClient, buildUser());

    expect(cache.getAll()).toHaveLength(1);
    expect(cache.getAll()[0]).toBe(signIn);
    expect(signIn.state.status).toBe('pending');
  });
});

describe('startSession and the values the tab kept for the earlier user', () => {
  it('removes them, so another user who signs in on this tab sees none', () => {
    const earlierUserId = '11111111-2222-4333-8444-555555555555';
    writeUserStorage('notes', earlierUserId, '["lumo"]');

    startSession(new QueryClient(), buildUser());

    expect(readUserStorage('notes', earlierUserId)).toBeNull();
  });
});

describe('startSession and the signed-out flag', () => {
  it('removes the signed-out flag of an earlier sign-out', () => {
    const queryClient = new QueryClient();
    endSession(queryClient, { reason: 'signed-out' });
    expect(queryClient.getQueryData(sessionKeys.signedOut())).toBe(true);

    startSession(queryClient, buildUser());

    expect(queryClient.getQueryData(sessionKeys.signedOut())).toBeUndefined();
  });
});

describe('announcing the sign-in to other tabs', () => {
  it('tells other tabs which user signed in', async () => {
    const channel = new FakeBroadcastChannel(SESSION_CHANNEL_NAME);
    const received: unknown[] = [];
    channel.onmessage = (event) => {
      received.push(event.data);
    };
    const user = buildUser();

    startSession(new QueryClient(), user);
    await flushChannelMessages();

    expect(received).toEqual([{ v: 1, type: 'signed-in', userId: user.id }]);
  });
});
