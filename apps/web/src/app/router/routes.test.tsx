import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from './routes';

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
    { path: '/login', heading: 'Sign in' },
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
});
