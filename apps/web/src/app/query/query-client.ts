import { QueryClient } from '@tanstack/react-query';

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // The board changes only through this user, so 30 s of freshness is safe.
        staleTime: 30_000,
        // The retry policy (network errors and 5xx only, never 4xx) comes with
        // the typed API errors in phase 13.
      },
    },
  });
}
