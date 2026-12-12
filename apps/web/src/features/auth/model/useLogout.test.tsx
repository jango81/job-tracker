import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { renderRoutes } from '../../../../test/render';
import {
  buildUser,
  LOGOUT_URL,
  logoutFails,
  logoutSucceeds,
  meReturns,
  REFRESH_URL,
  refreshSucceeds,
} from '../../../../test/msw/handlers/auth';
import { server } from '../../../../test/msw/server';
import { guardedRoutes } from '../../../../test/guarded-routes';
import {
  getAccessToken,
  refreshAccessToken,
  setAccessToken,
} from '@/shared/api';

const USER = buildUser();
const TOKEN = 'access-token';

/** Resolves when `resolve` is called; a test holds a response until it decides. */
function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** Renders the guarded app on `/` and waits until the account is shown in the header. */
async function renderSignedIn() {
  const rendered = renderRoutes(guardedRoutes, { initialEntries: ['/'] });
  expect(
    await screen.findByText(`Signed in as ${USER.email}`),
  ).toBeInTheDocument();
  return rendered;
}

let consoleError: MockInstance<typeof console.error>;

afterEach(() => {
  setAccessToken(null);
  vi.restoreAllMocks();
});

describe('useLogout', () => {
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

  it('does not restore the token when a refresh started during the logout answers after it', async () => {
    const user = userEvent.setup();
    const refreshStarted = deferred();
    const releaseRefresh = deferred();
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
        return HttpResponse.json({
          accessToken: 'late-token',
          tokenType: 'Bearer',
          expiresIn: 900,
        });
      }),
      meReturns(USER),
      http.post(LOGOUT_URL, () => {
        // A request that starts while the logout is answered gets a refresh of its own.
        void refreshAccessToken().catch(() => undefined);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { router } = await renderSignedIn();

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await refreshStarted.promise;
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    releaseRefresh.resolve();

    await waitFor(() => {
      expect(refreshRequests).toBe(2);
    });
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
          accessToken: 'rotated-token',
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

  describe('when the sign-out request fails', () => {
    it('keeps the session and the page, shows a message, and logs no bearer token', async () => {
      const user = userEvent.setup();
      consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      server.use(refreshSucceeds(TOKEN), meReturns(USER), logoutFails());
      const { router } = await renderSignedIn();

      await user.click(screen.getByRole('button', { name: 'Sign out' }));

      expect(
        await screen.findByText(
          'Could not sign out. Check your connection and try again.',
        ),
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
  });
});
