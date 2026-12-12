import { act, screen } from '@testing-library/react';
import { createRoot, type Root } from 'react-dom/client';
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
import { createMemoryRouter, RouterProvider } from 'react-router';
import { server } from '../../../test/msw/server';
import { api, setAccessToken } from '@/shared/api';
import { reactRootErrorHandlers } from '@/app/report-react-error';
import { RouteErrorPage } from './RouteErrorPage';

const APPLICATION_URL = '/api/v1/applications/abc';
const REACT_ROUTER_CAUGHT =
  'React Router caught the following error during render';

let consoleError: MockInstance<typeof console.error>;
let container: HTMLDivElement | null = null;
let root: Root | null = null;

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  container?.remove();
  root = null;
  container = null;
  setAccessToken(null);
  vi.restoreAllMocks();
});

/**
 * Mounts the router the way `main.tsx` does: `createRoot` with the app's own error handlers, so the
 * test sees what reaches the console in the real app, not in the test renderer.
 */
function mountLikeApp(router: ReturnType<typeof createMemoryRouter>): void {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container, reactRootErrorHandlers);
  act(() => {
    root?.render(<RouterProvider router={router} />);
  });
}

describe('errors thrown by a page, mounted like the app', () => {
  it('logs a caught page error exactly once, as route error, without its bearer token', async () => {
    setAccessToken('secret');
    server.use(
      http.get(APPLICATION_URL, () =>
        HttpResponse.text('upstream down', { status: 500 }),
      ),
    );
    const failure: unknown = await api
      .get('/applications/abc?search=Acme')
      .catch((error: unknown) => error);
    const router = createMemoryRouter(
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
      { initialEntries: ['/applications/abc'] },
    );

    mountLikeApp(router);

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Something went wrong',
      }),
    ).toBeInTheDocument();
    const calls = consoleError.mock.calls;
    // React Router's own console line holds the raw error while it renders the boundary. It is
    // written by React Router, outside the app's control, so the app's log must not depend on it.
    const rawErrorCalls = calls.filter((args) => args.includes(failure));
    expect(rawErrorCalls.map(([message]) => message)).toEqual([
      REACT_ROUTER_CAUGHT,
    ]);
    // The app writes the error once, as route error, and never as react error.
    const appCalls = calls.filter((args) => !args.includes(failure));
    expect(appCalls).toStrictEqual([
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
    expect(JSON.stringify(appCalls)).not.toContain('secret');
  });
});
