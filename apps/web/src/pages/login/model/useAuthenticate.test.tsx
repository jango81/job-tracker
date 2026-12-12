import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  authFails,
  buildUser,
  LOGIN_URL,
  loginSucceeds,
  ME_URL,
  meReturns,
  REGISTER_URL,
  unavailableResponse,
} from '../../../../test/msw/handlers/auth';
import { server } from '../../../../test/msw/server';
import {
  getAccessToken,
  ProblemDetailsError,
  setAccessToken,
} from '@/shared/api';
import { useAuthenticate } from './useAuthenticate';

const CREDENTIALS = { email: 'jane.doe@example.com', password: 'password1' };
const TOKEN = 'access-token-from-login';

afterEach(() => {
  setAccessToken(null);
});

function renderAuthenticate(mode: 'sign-in' | 'sign-up') {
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
  const hook = renderHook(() => useAuthenticate(mode), { wrapper });
  return { ...hook, queryClient };
}

describe('useAuthenticate', () => {
  it('sign-in posts the credentials, stores the token and loads the account', async () => {
    const user = buildUser();
    let loginBody: unknown;
    let meAuthorization: string | null = null;
    server.use(
      http.post(LOGIN_URL, async ({ request }) => {
        loginBody = await request.json();
        return HttpResponse.json({
          accessToken: TOKEN,
          tokenType: 'Bearer',
          expiresIn: 900,
        });
      }),
      meReturns(user, (request) => {
        meAuthorization = request.headers.get('Authorization');
      }),
    );
    const { result, queryClient } = renderAuthenticate('sign-in');

    act(() => {
      result.current.mutate(CREDENTIALS);
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(loginBody).toEqual(CREDENTIALS);
    expect(getAccessToken()).toBe(TOKEN);
    expect(meAuthorization).toBe(`Bearer ${TOKEN}`);
    expect(queryClient.getQueryData(['me'])).toEqual(user);
  });

  it('sign-up posts the credentials to the register endpoint', async () => {
    const user = buildUser();
    let registerBody: unknown;
    let loginCalled = false;
    server.use(
      http.post(REGISTER_URL, async ({ request }) => {
        registerBody = await request.json();
        return HttpResponse.json(
          { accessToken: TOKEN, tokenType: 'Bearer', expiresIn: 900 },
          { status: 201 },
        );
      }),
      loginSucceeds(TOKEN, () => {
        loginCalled = true;
      }),
      meReturns(user),
    );
    const { result, queryClient } = renderAuthenticate('sign-up');

    act(() => {
      result.current.mutate(CREDENTIALS);
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(registerBody).toEqual(CREDENTIALS);
    expect(loginCalled).toBe(false);
    expect(queryClient.getQueryData(['me'])).toEqual(user);
  });

  it('a refused sign-in keeps no token, sends no account request and reports the 401', async () => {
    let meRequests = 0;
    server.use(
      authFails(LOGIN_URL, 401, 'unauthenticated', {
        detail: 'Invalid email or password.',
      }),
      meReturns(buildUser(), () => {
        meRequests += 1;
      }),
    );
    const { result, queryClient } = renderAuthenticate('sign-in');

    act(() => {
      result.current.mutate(CREDENTIALS);
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error).toBeInstanceOf(ProblemDetailsError);
    expect(result.current.error).toMatchObject({ status: 401 });
    expect(getAccessToken()).toBeNull();
    expect(meRequests).toBe(0);
    expect(queryClient.getQueryData(['me'])).toBeUndefined();
  });

  it('clears the token and reports the error when the account load fails after sign-in', async () => {
    server.use(
      loginSucceeds(TOKEN),
      http.get(ME_URL, () => unavailableResponse(ME_URL)),
    );
    const { result, queryClient } = renderAuthenticate('sign-in');

    act(() => {
      result.current.mutate(CREDENTIALS);
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error).toMatchObject({ status: 503 });
    expect(getAccessToken()).toBeNull();
    expect(queryClient.getQueryData(['me'])).toBeUndefined();
  });
});
