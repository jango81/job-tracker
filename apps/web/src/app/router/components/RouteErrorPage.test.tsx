import { render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from 'vitest';
import {
  createMemoryRouter,
  RouterProvider,
  type RouteObject,
} from 'react-router';
import { server } from '../../../../test/msw/server';
import { api, setAccessToken } from '@/shared/api';
import { RouteErrorPage } from './RouteErrorPage';

const APPLICATION_PATH = '/api/v1/applications/abc';

let consoleError: MockInstance<typeof console.error>;

beforeEach(() => {
  // React and the logger both write to console.error; the tests read what was written.
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  setAccessToken(null);
  vi.restoreAllMocks();
});

function renderRoutes(routes: RouteObject[], path: string): void {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
}

/** The arguments of every `route error` log line, as the logger wrote them. */
function routeErrorLogs(): unknown[][] {
  return consoleError.mock.calls.filter(
    ([message]) => message === 'route error',
  );
}

describe('RouteErrorPage', () => {
  it('shows the error page with a link back to the board when a page chunk fails to load', async () => {
    renderRoutes(
      [
        {
          ErrorBoundary: RouteErrorPage,
          children: [
            {
              path: '/broken',
              lazy: () =>
                Promise.reject(
                  new TypeError('Failed to fetch dynamically imported module'),
                ),
            },
          ],
        },
      ],
      '/broken',
    );

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Something went wrong',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'This page could not be loaded. Go back to your board and try again.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to board' })).toHaveAttribute(
      'href',
      '/',
    );
    // The page logs in an effect, which can run after the heading is on screen.
    await waitFor(() => {
      expect(consoleError).toHaveBeenCalledWith('route error', {
        errorName: 'TypeError',
      });
    });
  });

  it('logs a failed request without its bearer token, body or query string', async () => {
    setAccessToken('secret');
    server.use(
      http.get(APPLICATION_PATH, () =>
        HttpResponse.text('upstream down', { status: 500 }),
      ),
    );
    const failure = await api
      .get('/applications/abc?search=Acme')
      .catch((error: unknown) => error);
    renderRoutes(
      [
        {
          ErrorBoundary: RouteErrorPage,
          children: [
            {
              path: '/applications/:id',
              Component: () => {
                throw failure;
              },
            },
          ],
        },
      ],
      '/applications/abc',
    );

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Something went wrong',
      }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(routeErrorLogs()).not.toHaveLength(0);
    });
    expect(routeErrorLogs()).toStrictEqual([
      [
        'route error',
        {
          errorName: 'AxiosError',
          status: 500,
          method: 'GET',
          route: '/applications/abc',
        },
      ],
    ]);
    expect(JSON.stringify(routeErrorLogs())).not.toContain('secret');
  });
});
