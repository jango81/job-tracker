import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import {
  createMemoryRouter,
  RouterProvider,
  type InitialEntry,
  type RouteObject,
} from 'react-router';
import { ToastProvider } from '@/shared/ui';

export interface RenderedRoutes {
  queryClient: QueryClient;
  router: ReturnType<typeof createMemoryRouter>;
}

/**
 * Renders the given routes with a fresh QueryClient (no retries) and a memory router. Each call
 * starts from an empty cache, so no test sees another test's data.
 */
export function renderRoutes(
  routes: RouteObject[],
  {
    initialEntries = ['/'],
    seed,
  }: {
    initialEntries?: InitialEntry[];
    /** Writes the cache before anything mounts, so no query starts a load of its own. */
    seed?: (queryClient: QueryClient) => void;
  } = {},
): RenderedRoutes {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  seed?.(queryClient);
  const router = createMemoryRouter(routes, { initialEntries });
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { queryClient, router };
}
