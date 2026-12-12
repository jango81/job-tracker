import type { QueryClient } from '@tanstack/react-query';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { renderRoutes } from '../../../../test/render';
import {
  buildUser,
  loginSucceeds,
  LOGOUT_URL,
  logoutFails,
  logoutSucceeds,
  meReturns,
  problemResponse,
  REFRESH_URL,
  refreshFails,
  refreshSucceeds,
  unauthenticatedResponse,
} from '../../../../test/msw/handlers/auth';
import { server } from '../../../../test/msw/server';
import { guardedRoutes } from '../../../../test/guarded-routes';
import {
  FakeLockManager,
  installLockManager,
  uninstallLockManager,
} from '../../../../test/fake-lock-manager';
import { FakeBroadcastChannel } from '../../../../test/fake-broadcast-channel';
import {
  api,
  getAccessToken,
  refreshAccessToken,
  SessionEndedError,
  setAccessToken,
} from '@/shared/api';
import { buildAccessToken } from '../../../../test/access-token';

const ROTATED_TOKEN = buildAccessToken('rotated-token');

const USER = buildUser();
const TOKEN = buildAccessToken('access-token');
const PING_URL = '/api/v1/ping';
/** The lock name `shared/api` uses for refreshes and logouts. */
const REFRESH_LOCK = 'job-tracker:auth-refresh';

/** Resolves when `resolve` is called; a test holds a response until it decides. */
function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** Renders the guarded app on `path` and waits until the account is shown in the header. */
async function renderSignedIn(path = '/') {
  const rendered = renderRoutes(guardedRoutes, { initialEntries: [path] });
  expect(
    await screen.findByText(`Signed in as ${USER.email}`),
  ).toBeInTheDocument();
  return rendered;
}

/** Another tab signs in as a different user and announces it on the session channel. */
function postSignInOfAnotherUser(): void {
  new FakeBroadcastChannel('job-tracker:session').postMessage({
    v: 1,
    type: 'signed-in',
    userId: '2d8e5b7a-9c41-4f3e-8a26-7b1d0c9e4f52',
  });
}

/**
 * Collects the errors the logout mutation settles with. The mutation cache reports them even after
 * `endSession` removed the mutation, so a test can wait for the logout to settle before it checks
 * that no failure was shown.
 */
function recordLogoutErrors(queryClient: QueryClient): unknown[] {
  const errors: unknown[] = [];
  queryClient.getMutationCache().subscribe((event) => {
    if (
      event.type === 'updated' &&
      event.action.type === 'error' &&
      event.mutation.options.mutationKey?.[1] === 'logout'
    ) {
      errors.push(event.action.error);
    }
  });
  return errors;
}

let consoleError: MockInstance<typeof console.error>;

afterEach(() => {
  uninstallLockManager();
  setAccessToken(null);
  vi.restoreAllMocks();
});

describe('useLogout', () => {
  it('after a sign-out and a new sign-in, an expired session on a protected page returns the user to that page', async () => {
    const user = userEvent.setup();
    server.use(
      refreshSucceeds(TOKEN),
      meReturns(USER),
      logoutSucceeds(),
      loginSucceeds(TOKEN),
    );
    const { router } = await renderSignedIn('/');
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    await user.type(await screen.findByLabelText('Email'), USER.email);
    await user.type(screen.getByLabelText('Password'), 'password1');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(
      await screen.findByText(`Signed in as ${USER.email}`),
    ).toBeInTheDocument();
    await act(async () => {
      await router.navigate('/applications/abc');
    });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/applications/abc');
    });

    // The session expires: the protected call is refused and so is the refresh.
    server.use(
      http.get(PING_URL, () => unauthenticatedResponse(PING_URL)),
      refreshFails(),
    );
    await api.get('/ping').catch(() => undefined);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(router.state.location.state).toEqual({
      from: expect.objectContaining({ pathname: '/applications/abc' }),
    });
  });

  it('signs out: sends POST /auth/logout, goes to /login, forgets the token and the cached data', async () => {
    const user = userEvent.setup();
    let logoutRequests = 0;
    server.use(
      refreshSucceeds(TOKEN),
      meReturns(USER),
      logoutSucceeds(() => {
        logoutRequests += 1;
      }),
    );
    const { queryClient, router } = await renderSignedIn();
    queryClient.setQueryData(['board'], { columns: [] });

    await user.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(logoutRequests).toBe(1);
    expect(getAccessToken()).toBeNull();
    expect(queryClient.getQueryData(['board'])).toBeUndefined();
  });

  it('signs out from a protected page without passing that page as the return path, and signing in again lands on the board', async () => {
    const user = userEvent.setup();
    server.use(
      refreshSucceeds(TOKEN),
      meReturns(USER),
      logoutSucceeds(),
      loginSucceeds(TOKEN),
    );
    const { router } = await renderSignedIn('/applications/abc');

    await user.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(router.state.location.state).toBeNull();

    await user.type(await screen.findByLabelText('Email'), USER.email);
    await user.type(screen.getByLabelText('Password'), 'password1');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(
      await screen.findByText(`Signed in as ${USER.email}`),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it('refuses a refresh started during the logout, so no late answer can restore the token', async () => {
    const user = userEvent.setup();
    let refreshRequests = 0;
    let refreshOutcome: unknown = null;
    server.use(
      refreshSucceeds(TOKEN, () => {
        refreshRequests += 1;
      }),
      meReturns(USER),
      http.post(LOGOUT_URL, async () => {
        // A request that starts while the logout is answered gets no refresh of its own.
        refreshOutcome = await refreshAccessToken().catch(
          (reason: unknown) => reason,
        );
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { router } = await renderSignedIn();
    const refreshesBeforeLogout = refreshRequests;

    await user.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(refreshOutcome).toBeInstanceOf(SessionEndedError);
    expect(refreshRequests).toBe(refreshesBeforeLogout);
    expect(getAccessToken()).toBeNull();
  });

  it('waits for a refresh already in flight, so logout is sent only after its answer', async () => {
    const user = userEvent.setup();
    const refreshStarted = deferred();
    const releaseRefresh = deferred();
    const events: string[] = [];
    let refreshRequests = 0;
    server.use(
      http.post(REFRESH_URL, async () => {
        refreshRequests += 1;
        if (refreshRequests === 1) {
          return HttpResponse.json({
            accessToken: TOKEN,
            tokenType: 'Bearer',
            expiresIn: 900,
          });
        }
        refreshStarted.resolve();
        await releaseRefresh.promise;
        events.push('refresh answered');
        return HttpResponse.json({
          accessToken: ROTATED_TOKEN,
          tokenType: 'Bearer',
          expiresIn: 900,
        });
      }),
      meReturns(USER),
      logoutSucceeds(() => {
        events.push('logout');
      }),
    );
    const { router } = await renderSignedIn();
    // A refresh that has started and not yet answered when Sign out is clicked.
    void refreshAccessToken().catch(() => undefined);
    await refreshStarted.promise;

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(events).toEqual([]);
    releaseRefresh.resolve();

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(events).toEqual(['refresh answered', 'logout']);
  });

  it('sends the logout while holding the cross-tab refresh lock, after another tab released it', async () => {
    const user = userEvent.setup();
    const locks = new FakeLockManager();
    installLockManager(locks);
    const heldDuringLogout: boolean[] = [];
    server.use(
      refreshSucceeds(TOKEN),
      meReturns(USER),
      logoutSucceeds(() => {
        heldDuringLogout.push(locks.isHeld(REFRESH_LOCK));
      }),
    );
    const { router } = await renderSignedIn();
    const releaseOtherTab = locks.holdFromOtherTab(REFRESH_LOCK);

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(heldDuringLogout).toEqual([]);
    releaseOtherTab();

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(heldDuringLogout).toEqual([true]);
  });

  it('starts no refresh while the logout runs, so a 401 of another request is not refreshed', async () => {
    const user = userEvent.setup();
    const logoutStarted = deferred();
    const releaseLogout = deferred();
    let refreshRequests = 0;
    server.use(
      refreshSucceeds(TOKEN, () => {
        refreshRequests += 1;
      }),
      meReturns(USER),
      http.post(LOGOUT_URL, async () => {
        logoutStarted.resolve();
        await releaseLogout.promise;
        return new HttpResponse(null, { status: 204 });
      }),
      http.get(PING_URL, () => unauthenticatedResponse(PING_URL)),
    );
    const { router } = await renderSignedIn();
    const refreshesBeforeLogout = refreshRequests;

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await logoutStarted.promise;
    const other = await api.get('/ping').catch((reason: unknown) => reason);

    expect(other).toBeInstanceOf(SessionEndedError);
    expect(refreshRequests).toBe(refreshesBeforeLogout);
    releaseLogout.resolve();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
  });

  it('reports no failure when another tab ends the session while the logout request runs', async () => {
    const user = userEvent.setup();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const logoutStarted = deferred();
    const releaseLogout = deferred();
    server.use(
      refreshSucceeds(TOKEN),
      meReturns(USER),
      logoutSucceeds(async () => {
        logoutStarted.resolve();
        await releaseLogout.promise;
      }),
    );
    const { queryClient } = await renderSignedIn();
    const logoutErrors = recordLogoutErrors(queryClient);

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await logoutStarted.promise;
    postSignInOfAnotherUser();
    await screen.findByRole('heading', { level: 1, name: 'Welcome back' });
    releaseLogout.resolve();

    await waitFor(() => {
      expect(logoutErrors).toHaveLength(1);
    });
    expect(logoutErrors[0]).toBeInstanceOf(SessionEndedError);
    expect(screen.queryByText(/Could not sign out/)).not.toBeInTheDocument();
    expect(errors).not.toHaveBeenCalledWith(
      'sign-out failed',
      expect.anything(),
    );
  });

  it('sends no logout when another tab ends the session while the logout waits for the lock', async () => {
    const user = userEvent.setup();
    const locks = new FakeLockManager();
    installLockManager(locks);
    let logoutRequests = 0;
    server.use(
      refreshSucceeds(TOKEN),
      meReturns(USER),
      logoutSucceeds(() => {
        logoutRequests += 1;
      }),
    );
    const { queryClient } = await renderSignedIn();
    const logoutErrors = recordLogoutErrors(queryClient);
    const releaseOtherTab = locks.holdFromOtherTab(REFRESH_LOCK);

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    postSignInOfAnotherUser();
    await screen.findByRole('heading', { level: 1, name: 'Welcome back' });
    releaseOtherTab();

    await waitFor(() => {
      expect(logoutErrors).toHaveLength(1);
    });
    expect(logoutErrors[0]).toBeInstanceOf(SessionEndedError);
    expect(logoutRequests).toBe(0);
    expect(screen.queryByText(/Could not sign out/)).not.toBeInTheDocument();
  });

  describe('when the sign-out request fails', () => {
    it('keeps the session and the page, shows a message, and logs no bearer token', async () => {
      const user = userEvent.setup();
      consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      server.use(refreshSucceeds(TOKEN), meReturns(USER), logoutFails());
      const { router } = await renderSignedIn();

      await user.click(screen.getByRole('button', { name: 'Sign out' }));

      expect(
        await screen.findByText('Could not sign out. Try again.'),
      ).toBeInTheDocument();
      expect(
        screen.getByText(`Signed in as ${USER.email}`),
      ).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/');
      expect(getAccessToken()).toBe(TOKEN);
      await waitFor(() => {
        expect(consoleError).toHaveBeenCalledWith('sign-out failed', {
          errorName: 'ProblemDetailsError',
          status: 500,
          route: LOGOUT_URL,
        });
      });
      expect(JSON.stringify(consoleError.mock.calls)).not.toContain(TOKEN);
    });

    it('lowers the logout gate, so a later refresh works', async () => {
      const user = userEvent.setup();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      let refreshRequests = 0;
      server.use(
        refreshSucceeds(TOKEN, () => {
          refreshRequests += 1;
        }),
        meReturns(USER),
        logoutFails(),
      );
      await renderSignedIn();
      const refreshesBeforeLogout = refreshRequests;

      await user.click(screen.getByRole('button', { name: 'Sign out' }));
      expect(
        await screen.findByText('Could not sign out. Try again.'),
      ).toBeInTheDocument();

      await expect(refreshAccessToken()).resolves.toBe(TOKEN);
      expect(refreshRequests).toBe(refreshesBeforeLogout + 1);
    });

    it.each([
      [
        'a network failure',
        () => HttpResponse.error(),
        'Could not sign out. Check your connection and try again.',
      ],
      [
        'a rate limit',
        () =>
          problemResponse(429, 'rate-limited', LOGOUT_URL, {
            retryAfterSeconds: 60,
          }),
        'Too many attempts. Wait a minute and try again.',
      ],
    ])('shows the message for %s', async (_label, respond, message) => {
      const user = userEvent.setup();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      server.use(
        refreshSucceeds(TOKEN),
        meReturns(USER),
        http.post(LOGOUT_URL, respond),
      );
      await renderSignedIn();

      await user.click(screen.getByRole('button', { name: 'Sign out' }));

      expect(await screen.findByText(message)).toBeInTheDocument();
    });
  });
});
