import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  authFails,
  buildUser,
  LOGIN_URL,
  loginSucceeds,
  LOGOUT_URL,
  logoutFails,
  logoutSucceeds,
  ME_URL,
  meReturns,
  REGISTER_URL,
  registerSucceeds,
  unavailableResponse,
} from '../../../../test/msw/handlers/auth';
import { server } from '../../../../test/msw/server';
import {
  FakeLockManager,
  installLockManager,
  uninstallLockManager,
} from '../../../../test/fake-lock-manager';
import {
  api,
  ContractError,
  getAccessToken,
  ProblemDetailsError,
  SessionEndedError,
  setAccessToken,
} from '@/shared/api';
import { AccountLoadError } from './auth-errors';
import { endSession, useMe } from '@/entities/session';
import { useAuthenticate } from './useAuthenticate';
import { buildAccessToken } from '../../../../test/access-token';

const CREDENTIALS = { email: 'jane.doe@example.com', password: 'password1' };
const TOKEN = buildAccessToken('access-token-from-login');

afterEach(() => {
  uninstallLockManager();
  vi.useRealTimers();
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
  // The session starts anonymous, so the session hook below reads the cache without loading it.
  endSession(queryClient);
  const hook = renderHook(() => useAuthenticate(mode), { wrapper });
  const session = renderHook(() => useMe(), { wrapper });
  return { ...hook, session };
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
    const { result, session } = renderAuthenticate('sign-in');

    act(() => {
      result.current.mutate(CREDENTIALS);
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(loginBody).toEqual(CREDENTIALS);
    expect(getAccessToken()).toBe(TOKEN);
    expect(meAuthorization).toBe(`Bearer ${TOKEN}`);
    await waitFor(() => {
      expect(session.result.current).toEqual({
        status: 'authenticated',
        user,
      });
    });
  });

  it('sign-up posts the credentials to the register endpoint', async () => {
    const user = buildUser();
    let registerBody: unknown;
    let loginCalled = false;
    server.use(
      registerSucceeds(TOKEN, async (request) => {
        registerBody = await request.json();
      }),
      loginSucceeds(TOKEN, () => {
        loginCalled = true;
      }),
      meReturns(user),
    );
    const { result, session } = renderAuthenticate('sign-up');

    act(() => {
      result.current.mutate(CREDENTIALS);
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(registerBody).toEqual(CREDENTIALS);
    expect(loginCalled).toBe(false);
    await waitFor(() => {
      expect(session.result.current).toEqual({
        status: 'authenticated',
        user,
      });
    });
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
    const { result, session } = renderAuthenticate('sign-in');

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
    expect(session.result.current).toEqual({
      status: 'anonymous',
      signedOut: false,
    });
  });

  it('clears the token and reports the error when the account load fails after sign-in', async () => {
    server.use(
      loginSucceeds(TOKEN),
      http.get(ME_URL, () => unavailableResponse(ME_URL)),
      // A failed account load now also ends the server session, so the logout is answered too.
      logoutSucceeds(),
    );
    const { result, session } = renderAuthenticate('sign-in');

    act(() => {
      result.current.mutate(CREDENTIALS);
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error).toBeInstanceOf(AccountLoadError);
    expect(result.current.error).toMatchObject({ cause: { status: 503 } });
    expect(getAccessToken()).toBeNull();
    expect(session.result.current).toEqual({
      status: 'anonymous',
      signedOut: false,
    });
  });

  it('fails with a contract error, keeps no token and ends the server session when the sign-in token is not a JWT with a user id', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let meRequests = 0;
    let logoutRequests = 0;
    server.use(
      loginSucceeds('opaque-token'),
      meReturns(buildUser(), () => {
        meRequests += 1;
      }),
      logoutSucceeds(() => {
        logoutRequests += 1;
      }),
    );
    const { result } = renderAuthenticate('sign-in');

    act(() => {
      result.current.mutate(CREDENTIALS);
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error).toBeInstanceOf(ContractError);
    expect(getAccessToken()).toBeNull();
    expect(meRequests).toBe(0);
    expect(logoutRequests).toBe(1);
  });

  it.each(['sign-in', 'sign-up'] as const)(
    'sends the %s request while holding the cross-tab refresh lock, which its cookie must not race',
    async (mode) => {
      const locks = new FakeLockManager();
      installLockManager(locks);
      const heldDuringRequest: boolean[] = [];
      const record = (): void => {
        heldDuringRequest.push(locks.isHeld('job-tracker:auth-refresh'));
      };
      server.use(
        mode === 'sign-in'
          ? loginSucceeds(TOKEN, record)
          : registerSucceeds(TOKEN, record),
        meReturns(buildUser()),
      );
      const { result } = renderAuthenticate(mode);

      act(() => {
        result.current.mutate(CREDENTIALS);
      });

      await waitFor(() => {
        expect(result.current.isSuccess).toBe(true);
      });
      expect(heldDuringRequest).toEqual([true]);
    },
  );

  it('logs an unexpected failure once, with the mode and the error name only', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    server.use(http.post(LOGIN_URL, () => HttpResponse.error()));
    const { result } = renderAuthenticate('sign-in');

    act(() => {
      result.current.mutate(CREDENTIALS);
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith('authentication request failed', {
      mode: 'sign-in',
      errorName: 'AxiosError',
    });
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(
      CREDENTIALS.password,
    );
    consoleError.mockRestore();
  });

  it('warns once, with the count of unmatched pointers only, when a 400 has pointers no field takes', async () => {
    const consoleWarn = vi
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);
    server.use(
      authFails(LOGIN_URL, 400, 'validation-error', {
        errors: [
          { pointer: '#/company', detail: 'Unknown field.' },
          { pointer: '#/email', detail: 'This address is not accepted.' },
        ],
      }),
    );
    const { result } = renderAuthenticate('sign-in');

    act(() => {
      result.current.mutate(CREDENTIALS);
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(consoleWarn).toHaveBeenCalledTimes(1);
    expect(consoleWarn).toHaveBeenCalledWith(
      'auth validation pointer not mapped',
      {
        mode: 'sign-in',
        unmatchedCount: 1,
      },
    );
    expect(JSON.stringify(consoleWarn.mock.calls)).not.toContain('#/company');
    consoleWarn.mockRestore();
  });

  it('still logs the failure once when the component that started the request has unmounted', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    server.use(http.post(REGISTER_URL, () => HttpResponse.error()));
    const { result, unmount } = renderAuthenticate('sign-up');

    act(() => {
      result.current.mutate(CREDENTIALS);
    });
    unmount();

    await waitFor(() => {
      expect(consoleError).toHaveBeenCalled();
    });
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith('authentication request failed', {
      mode: 'sign-up',
      errorName: 'AxiosError',
    });
    consoleError.mockRestore();
  });

  it('ends the server session without the token when the account load fails', async () => {
    let logoutRequests = 0;
    let logoutAuthorization: string | null = 'not called';
    server.use(
      loginSucceeds(TOKEN),
      http.get(ME_URL, () => unavailableResponse(ME_URL)),
      logoutSucceeds((request) => {
        logoutRequests += 1;
        logoutAuthorization = request.headers.get('Authorization');
      }),
    );
    const { result } = renderAuthenticate('sign-in');

    act(() => {
      result.current.mutate(CREDENTIALS);
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(logoutRequests).toBe(1);
    expect(logoutAuthorization).toBeNull();
    expect(getAccessToken()).toBeNull();
  });

  it('reports the account error, not the logout error, when the logout answers 500', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    server.use(
      loginSucceeds(TOKEN),
      http.get(ME_URL, () => unavailableResponse(ME_URL)),
      logoutFails(),
    );
    const { result } = renderAuthenticate('sign-in');

    act(() => {
      result.current.mutate(CREDENTIALS);
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error).toBeInstanceOf(AccountLoadError);
    expect(result.current.error).toMatchObject({
      cause: { status: 503 },
    });
    expect(getAccessToken()).toBeNull();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('reports the account error when the logout request cannot reach the server', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    server.use(
      loginSucceeds(TOKEN),
      http.get(ME_URL, () => unavailableResponse(ME_URL)),
      http.post(LOGOUT_URL, () => HttpResponse.error()),
    );
    const { result } = renderAuthenticate('sign-in');

    act(() => {
      result.current.mutate(CREDENTIALS);
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error).toBeInstanceOf(AccountLoadError);
    expect(result.current.error).toMatchObject({
      cause: { status: 503 },
    });
    expect(getAccessToken()).toBeNull();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('gives up on a logout that never answers after the short best-effort timeout and reports the account error', async () => {
    // The request timeout is a timer, so it is faked. The clock keeps moving with real time, so
    // `waitFor` still polls without a real sleep.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let logoutStarted = false;
    server.use(
      loginSucceeds(TOKEN),
      http.get(ME_URL, () => unavailableResponse(ME_URL)),
      http.post(LOGOUT_URL, async () => {
        logoutStarted = true;
        await delay('infinite');
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { result } = renderAuthenticate('sign-in');

    act(() => {
      result.current.mutate(CREDENTIALS);
    });
    await waitFor(() => {
      expect(logoutStarted).toBe(true);
    });
    expect(result.current.isPending).toBe(true);
    // 3 seconds, well short of the 15 second default, so only the best-effort timeout can end it.
    await act(() => vi.advanceTimersByTimeAsync(3_000));

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error).toBeInstanceOf(AccountLoadError);
    expect(result.current.error).toMatchObject({ cause: { status: 503 } });
  });
});

describe('a sign-in ends the earlier token session', () => {
  it('refuses an account answer that was requested before the sign-in, and keeps the signed-in user', async () => {
    const oldUser = buildUser({ email: 'old.user@example.com' });
    const newUser = buildUser({ email: CREDENTIALS.email });
    let markOldStarted: () => void = () => {};
    const oldStarted = new Promise<void>((resolve) => {
      markOldStarted = resolve;
    });
    let releaseOld: () => void = () => {};
    const oldReleased = new Promise<void>((resolve) => {
      releaseOld = resolve;
    });
    server.use(
      http.get(ME_URL, async ({ request }) => {
        if (request.headers.get('authorization') === 'Bearer old-token') {
          markOldStarted();
          await oldReleased;
          return HttpResponse.json(oldUser);
        }
        return HttpResponse.json(newUser);
      }),
      loginSucceeds(TOKEN),
    );
    // The earlier session is anonymous, then an account request of it is sent.
    const { result, session } = renderAuthenticate('sign-in');
    setAccessToken('old-token');
    const late: Promise<unknown> = api
      .get('/auth/me')
      .catch((reason: unknown) => reason);
    await oldStarted;

    act(() => {
      result.current.mutate(CREDENTIALS);
    });
    await waitFor(() => {
      expect(session.result.current).toEqual({
        status: 'authenticated',
        user: newUser,
      });
    });
    releaseOld();

    expect(await late).toBeInstanceOf(SessionEndedError);
    expect(getAccessToken()).toBe(TOKEN);
    expect(session.result.current).toEqual({
      status: 'authenticated',
      user: newUser,
    });
  });
});
