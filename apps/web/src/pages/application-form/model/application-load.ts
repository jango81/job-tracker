import { z } from 'zod';
import { ProblemDetailsError } from '@/shared/api';

/**
 * True when a route id can be an application id. A value that is not a UUID is not an application,
 * so the edit page answers "not found" without asking the server.
 */
export function isApplicationId(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

/**
 * How an edit page shows a failed load: `not-found` when the server has no such application, and
 * `error` for everything else (a network failure, a server error, a response that breaks the contract).
 */
export function describeLoadFailure(error: unknown): 'not-found' | 'error' {
  return error instanceof ProblemDetailsError &&
    error.errorType === 'application-not-found'
    ? 'not-found'
    : 'error';
}
