import {
  ContractError,
  isNetworkFailure,
  ProblemDetailsError,
  SessionEndedError,
  toErrorLogContext,
} from '@/shared/api';
import { logger } from '@/shared/lib';

const NETWORK_MESSAGE =
  'Could not reach the server. Check your connection and try again.';
const RATE_LIMITED_MESSAGE = 'Too many requests. Wait a minute and try again.';

/**
 * The text a failed request shows the user. The network and the rate limit have their own texts;
 * every other failure shows the `fallback` of the action. It branches on the status and the error
 * type, never on the server text.
 */
export function describeRequestFailure(
  error: unknown,
  fallback: string,
): string {
  if (isNetworkFailure(error)) {
    return NETWORK_MESSAGE;
  }
  if (
    error instanceof ProblemDetailsError &&
    error.status === 429 &&
    error.errorType === 'rate-limited'
  ) {
    return RATE_LIMITED_MESSAGE;
  }
  return fallback;
}

/**
 * Logs a failed request that is not a client mistake: a network failure, a 5xx answer or any other
 * value. A 4xx problem is expected, a `ContractError` is already logged by the parser, and a
 * `SessionEndedError` is a normal sign-out. Call it once per failed request. Only the fields that
 * `toErrorLogContext` picks are logged: never the company, the role or the response.
 */
export function logRequestFailure(event: string, error: unknown): void {
  if (error instanceof ProblemDetailsError && error.status < 500) {
    return;
  }
  if (error instanceof ContractError || error instanceof SessionEndedError) {
    return;
  }
  logger.error(event, toErrorLogContext(error));
}
