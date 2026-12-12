import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@/shared/ui';
import { act, render, screen } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { server } from '../../../test/msw/server';
import { preloadPages } from '../../../test/preload-pages';
import {
  buildUser,
  meReturns,
  REFRESH_URL,
  refreshFails,
  refreshSucceeds,
  unauthenticatedResponse,
} from '../../../test/msw/handlers/auth';
import {
  api,
  getAccessToken,
  ProblemDetailsError,
  setAccessToken,
} from '@/shared/api';
import { routes } from './routes';
import { buildAccessToken } from '../../../test/access-token';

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
