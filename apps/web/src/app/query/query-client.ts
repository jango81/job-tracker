import { QueryClient } from '@tanstack/react-query';
import {
  ContractError,
  ProblemDetailsError,
  SessionEndedError,
} from '@/shared/api';

/** How many times a failed query is retried (network errors and 5xx) before it is shown as failed. */
const MAX_QUERY_RETRIES = 3;

/**
 * The default retry policy of queries. A 4xx answer is the client's fault and will not change on a
 * retry, a contract break does not heal by itself, and an answer of an ended token session is
 * never sent again, so none of them is retried. A network error and a
 * 5xx answer are retried up to `MAX_QUERY_RETRIES` times.
 */
export function shouldRetryQuery(
  failureCount: number,
  error: unknown,
): boolean {
  if (error instanceof ContractError || error instanceof SessionEndedError) {
    return false;
  }
  if (error instanceof ProblemDetailsError && error.status < 500) {
    return false;
  }
  return failureCount < MAX_QUERY_RETRIES;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // The board changes only through this user, so 30 s of freshness is safe.
        staleTime: 30_000,
        retry: shouldRetryQuery,
      },
    },
  });
}
