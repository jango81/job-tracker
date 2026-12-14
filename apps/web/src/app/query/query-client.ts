import {
  QueryCache,
  QueryClient,
  type Query,
  type QueryKey,
} from '@tanstack/react-query';
import {
  ContractError,
  ProblemDetailsError,
  SessionEndedError,
  toErrorLogContext,
} from '@/shared/api';
import { logger } from '@/shared/lib';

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

/**
 * Logs a query that failed for good: once, after its last retry. A contract break is already logged
 * by the parser, an ended session is expected, and a 4xx answer is the client's own mistake, so none
 * of them is logged here. The context holds the first segment of the query key and a summary of the
 * error, never its message, its response body or the rest of the key. A failed refetch with data on
 * screen is a warning; a load without data is an error.
 */
export function logQueryError(
  error: unknown,
  query: Query<unknown, unknown, unknown, QueryKey>,
): void {
  if (error instanceof ContractError || error instanceof SessionEndedError) {
    return;
  }
  if (error instanceof ProblemDetailsError && error.status < 500) {
    return;
  }
  const [name] = query.queryKey;
  const context = {
    query: typeof name === 'string' ? name : 'unknown',
    ...toErrorLogContext(error),
  };
  if (query.state.data === undefined) {
    logger.error('query failed', context);
  } else {
    logger.warn('query refetch failed, cached data kept', context);
  }
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({ onError: logQueryError }),
    defaultOptions: {
      queries: {
        // The board changes only through this user, so 30 s of freshness is safe.
        staleTime: 30_000,
        retry: shouldRetryQuery,
      },
    },
  });
}
