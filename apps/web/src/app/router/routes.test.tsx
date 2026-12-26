import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@/shared/ui';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { setAccessToken } from '@/shared/api';
import { server } from '../../../test/msw/server';
import {
  buildUser,
  meReturns,
  refreshFails,
  refreshSucceeds,
} from '../../../test/msw/handlers/auth';
import { preloadPages } from '../../../test/preload-pages';
import { routes } from './routes';
import {
  applicationReturns,
  buildApplication,
  historyReturns,
} from '../../../test/msw/handlers/application';
import { buildAccessToken } from '../../../test/access-token';

const ACCESS_TOKEN = buildAccessToken('access-token');

beforeAll(async () => {
  // The first lazy page of a run pays its cold transform; this keeps it out of the findBy timeout.
  await preloadPages();
});

beforeEach(() => {
  // The root layout restores the session first; these tests start signed out unless they sign in.
  server.use(refreshFails());
});

afterEach(() => {
  // A signed-in test leaves its token in memory; the next test must start with none.
  setAccessToken(null);
});

function renderRoute(path: string) {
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
}

/** Makes the session restore as a signed-in user, so the guard lets the page through. */
function signIn() {
  server.use(refreshSucceeds(ACCESS_TOKEN), meReturns(buildUser()));
}

describe('routes', () => {
  it('renders the Welcome back page at /login', async () => {
    renderRoute('/login');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome back' }),
    ).toBeInTheDocument();
  });

  it.each([
    { path: '/', heading: 'Board' },
    { path: '/applications/new', heading: 'New application' },
    { path: '/applications/abc', heading: 'Application not found' },
    {
      path: '/applications/5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b',
      heading: 'Backend Developer',
    },
    {
      path: '/applications/5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b/edit',
      heading: 'Edit application',
    },
    { path: '/contacts', heading: 'Contacts' },
  ])(
    'renders the $heading page at $path for a signed-in user',
    async ({ path, heading }) => {
      signIn();
      // The edit and detail pages load their application (and the detail page its history), so every
      // row gets them; the other pages ignore them.
      server.use(
        applicationReturns(
          buildApplication({ id: '5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b' }),
        ),
        historyReturns([]),
      );
      renderRoute(path);

      expect(
        await screen.findByRole('heading', { level: 1, name: heading }),
      ).toBeInTheDocument();
    },
  );

  it('shows Welcome back for an anonymous user on a protected path', async () => {
    renderRoute('/applications/abc');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Welcome back' }),
    ).toBeInTheDocument();
  });

  it('shows Page not found for a path that matches no route', async () => {
    signIn();
    renderRoute('/no-such-page');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Page not found' }),
    ).toBeInTheDocument();
  });

  it('shows the not-found page outside the app shell: one main landmark and no main navigation', async () => {
    signIn();
    renderRoute('/no-such-page');

    await screen.findByRole('heading', { level: 1, name: 'Page not found' });
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(
      screen.queryByRole('navigation', { name: 'Main' }),
    ).not.toBeInTheDocument();
  });
});
