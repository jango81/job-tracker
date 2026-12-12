import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { server } from '../../../test/msw/server';
import { refreshFails } from '../../../test/msw/handlers/auth';
import { preloadPages } from '../../../test/preload-pages';
import { routes } from './routes';

beforeAll(async () => {
  // The first lazy page of a run pays its cold transform; this keeps it out of the findBy timeout.
  await preloadPages();
});

beforeEach(() => {
  // The root layout restores the session first; these tests start signed out.
  server.use(refreshFails());
});

function renderRoute(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });

  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('routes', () => {
  it.each([
    { path: '/login', heading: 'Welcome back' },
    { path: '/', heading: 'Board' },
    { path: '/applications/new', heading: 'New application' },
    { path: '/applications/abc', heading: 'Application' },
    { path: '/applications/abc/edit', heading: 'Edit application' },
    { path: '/contacts', heading: 'Contacts' },
  ])('renders the $heading page at $path', async ({ path, heading }) => {
    renderRoute(path);

    expect(
      await screen.findByRole('heading', { level: 1, name: heading }),
    ).toBeInTheDocument();
  });

  it('shows Page not found for a path that matches no route', async () => {
    renderRoute('/no-such-page');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Page not found' }),
    ).toBeInTheDocument();
  });
});
