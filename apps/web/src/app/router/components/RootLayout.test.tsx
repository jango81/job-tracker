import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@/shared/ui';
import { act, render, screen } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { server } from '../../../../test/msw/server';
import { preloadPages } from '../../../../test/preload-pages';
import {
  buildUser,
  logoutSucceeds,
  ME_URL,
  meReturns,
  REFRESH_URL,
  refreshFails,
  refreshSucceeds,
  unauthenticatedResponse,
  unavailableResponse,
} from '../../../../test/msw/handlers/auth';
import {
  api,
  getAccessToken,
  ProblemDetailsError,
  setAccessToken,
} from '@/shared/api';
import { routes } from '../routes';
import { buildAccessToken } from '../../../../test/access-token';
import {
  FakeBroadcastChannel,
  flushChannelMessages,
} from '../../../../test/fake-broadcast-channel';

/** The channel name of `entities/session`, which keeps it private. */
const SESSION_CHANNEL = 'job-tracker:session';

const NEW_TOKEN = buildAccessToken('new-token');

const PING_PATH = '/ping';
const PING_URL = `/api/v1${PING_PATH}`;

beforeAll(async () => {
  // The first lazy page of a run pays its cold transform; this keeps it out of the findBy timeout.
  await preloadPages();
});

afterEach(() => {
  setAccessToken(null);
});

/** Resolves when `resolve` is called; a test holds a response until it decides. */
function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function renderApp(path: string): {
  queryClient: QueryClient;
  router: ReturnType<typeof createMemoryRouter>;
} {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { queryClient, router };
}

describe('RootLayout', () => {
  it('shows the loader while the session loads, then the page', async () => {
    // The refresh answers only after the test releases it, so the loader stays on screen.
    const refreshReleased = deferred();
    server.use(
      http.post(REFRESH_URL, async () => {
        await refreshReleased.promise;
        return HttpResponse.json({
          accessToken: NEW_TOKEN,
          tokenType: 'Bearer',
          expiresIn: 900,
        });
      }),
      meReturns(buildUser()),
    );

    renderApp('/');

    expect(
      await screen.findByRole('status', { name: 'Loading…' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { level: 1, name: 'Board' }),
    ).not.toBeInTheDocument();

    await act(async () => {
      refreshReleased.resolve();
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Board' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('status', { name: 'Loading…' }),
    ).not.toBeInTheDocument();
  });

  it('ends the session and sends the user to /login when a request is refused and the refresh is refused', async () => {
    server.use(
      refreshSucceeds(NEW_TOKEN),
      meReturns(buildUser()),
      http.get(PING_URL, () => unauthenticatedResponse(PING_URL)),
    );
    const { queryClient } = renderApp('/');
    await screen.findByRole('heading', { level: 1, name: 'Board' });
    queryClient.setQueryData(['board'], { columns: [] });
    server.use(refreshFails());

    const error: unknown = await api
      .get(PING_PATH)
      .catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(ProblemDetailsError);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome back' }),
    ).toBeInTheDocument();
    expect(queryClient.getQueryData(['board'])).toBeUndefined();
    expect(getAccessToken()).toBeNull();
  });

  it('passes the page the user was on to /login, so sign-in can return them there', async () => {
    server.use(
      refreshSucceeds(NEW_TOKEN),
      meReturns(buildUser()),
      http.get(PING_URL, () => unauthenticatedResponse(PING_URL)),
    );
    const { router } = renderApp('/contacts');
    await screen.findByRole('heading', { level: 1, name: 'Contacts' });
    server.use(refreshFails());

    await api.get(PING_PATH).catch(() => undefined);

    await screen.findByRole('heading', { level: 1, name: 'Welcome back' });
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.state).toEqual({
      from: expect.objectContaining({ pathname: '/contacts' }),
    });
  });
});

describe('session changes in other tabs', () => {
  const USER_X = buildUser();
  const USER_Y = buildUser({
    id: '2d8e5b7a-9c41-4f3e-8a26-7b1d0c9e4f52',
    email: 'other.user@example.com',
  });
  const USER_Y_TOKEN = buildAccessToken('user-y-token', { sub: USER_Y.id });

  /** Another tab on the session channel; it posts as a real tab would. */
  function otherTab(): (message: unknown) => void {
    const channel = new FakeBroadcastChannel(SESSION_CHANNEL);
    return (message) => {
      channel.postMessage(message);
    };
  }

  /** Answers `/auth/me` with the user of the bearer token, as the API does. */
  function meByToken() {
    return http.get(ME_URL, ({ request }) =>
      HttpResponse.json(
        request.headers.get('authorization') === `Bearer ${USER_Y_TOKEN}`
          ? USER_Y
          : USER_X,
      ),
    );
  }

  /** Renders the app signed in as X on `path`, and counts logout requests. */
  async function renderSignedInAsX(path: string) {
    const logouts = { count: 0 };
    server.use(
      refreshSucceeds(NEW_TOKEN),
      meReturns(USER_X),
      logoutSucceeds(() => {
        logouts.count += 1;
      }),
    );
    const app = renderApp(path);
    expect(await screen.findByText(USER_X.email)).toBeInTheDocument();
    return { ...app, logouts };
  }

  it('ends the session when another tab signs in as someone else, without a return path or a logout', async () => {
    const { queryClient, router, logouts } =
      await renderSignedInAsX('/contacts');
    queryClient.setQueryData(['board'], { columns: [] });
    const postFromOtherTab = otherTab();

    postFromOtherTab({ v: 1, type: 'signed-in', userId: USER_Y.id });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome back' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.state).toBeNull();
    expect(queryClient.getQueryData(['board'])).toBeUndefined();
    expect(getAccessToken()).toBeNull();
    expect(logouts.count).toBe(0);
  });

  it('ends the session when the same user signs out in another tab', async () => {
    const { logouts } = await renderSignedInAsX('/');
    const postFromOtherTab = otherTab();

    postFromOtherTab({ v: 1, type: 'signed-out', userId: USER_X.id });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome back' }),
    ).toBeInTheDocument();
    expect(logouts.count).toBe(0);
  });

  it('keeps the page when the other tab signs in as the same user or another user signs out', async () => {
    await renderSignedInAsX('/');
    const postFromOtherTab = otherTab();

    postFromOtherTab({ v: 1, type: 'signed-in', userId: USER_X.id });
    postFromOtherTab({ v: 1, type: 'signed-out', userId: USER_Y.id });
    await act(flushChannelMessages);

    expect(screen.getByText(USER_X.email)).toBeInTheDocument();
    expect(getAccessToken()).toBe(NEW_TOKEN);
  });

  it('loads the session again when another tab signs in as someone else while this tab is still loading', async () => {
    const firstRefresh = deferred();
    let refreshCalls = 0;
    server.use(
      http.post(REFRESH_URL, async () => {
        refreshCalls += 1;
        if (refreshCalls === 1) {
          // Started with X's cookie; it answers only after Y has signed in elsewhere.
          await firstRefresh.promise;
          return HttpResponse.json({
            accessToken: NEW_TOKEN,
            tokenType: 'Bearer',
            expiresIn: 900,
          });
        }
        return HttpResponse.json({
          accessToken: USER_Y_TOKEN,
          tokenType: 'Bearer',
          expiresIn: 900,
        });
      }),
      meByToken(),
    );
    renderApp('/');
    await screen.findByRole('status', { name: 'Loading…' });
    const postFromOtherTab = otherTab();

    postFromOtherTab({ v: 1, type: 'signed-in', userId: USER_Y.id });

    expect(await screen.findByText(USER_Y.email)).toBeInTheDocument();
    await act(async () => {
      firstRefresh.resolve();
    });
    await act(flushChannelMessages);
    expect(screen.getByText(USER_Y.email)).toBeInTheDocument();
    expect(screen.queryByText(USER_X.email)).not.toBeInTheDocument();
    expect(getAccessToken()).toBe(USER_Y_TOKEN);
  });

  it('forgets the token when the load failed, so Try again refuses the token of the user who signed in elsewhere', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    server.use(
      refreshSucceeds(NEW_TOKEN),
      http.get(ME_URL, () => unavailableResponse(ME_URL)),
    );
    renderApp('/');
    await screen.findByRole('heading', {
      level: 1,
      name: 'We could not load your account',
    });
    const postFromOtherTab = otherTab();

    postFromOtherTab({ v: 1, type: 'signed-in', userId: USER_Y.id });
    await act(flushChannelMessages);
    expect(getAccessToken()).toBeNull();
    server.use(refreshSucceeds(USER_Y_TOKEN), meByToken());
    await act(async () => {
      screen.getByRole('button', { name: 'Try again' }).click();
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome back' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(USER_Y.email)).not.toBeInTheDocument();
    expect(getAccessToken()).toBeNull();
  });

  it('ignores session changes while signed out', async () => {
    let refreshCalls = 0;
    server.use(
      refreshFails(() => {
        refreshCalls += 1;
      }),
    );
    renderApp('/login');
    await screen.findByRole('heading', { level: 1, name: 'Welcome back' });
    const postFromOtherTab = otherTab();

    postFromOtherTab({ v: 1, type: 'signed-in', userId: USER_Y.id });
    await act(flushChannelMessages);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Welcome back' }),
    ).toBeInTheDocument();
    expect(refreshCalls).toBe(1);
  });
});
