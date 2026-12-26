import { z } from 'zod';
import type { FetchStatus } from '@tanstack/react-query';
import { ProblemDetailsError } from '@/shared/api';

/**
 * True when a route id can be an application id. A value that is not a UUID is not an application,
 * so the page answers "not found" without asking the server.
 */
export function isApplicationId(id: string): boolean {
  return z.uuid().safeParse(id).success;
}

/**
 * How a page that shows one application shows a failed load: `not-found` when the server has no
 * such application, and `error` for everything else (a network failure, a server error, a response
 * that breaks the contract).
 */
export function describeLoadFailure(error: unknown): 'not-found' | 'error' {
  return error instanceof ProblemDetailsError &&
    error.errorType === 'application-not-found'
    ? 'not-found'
    : 'error';
}

export type ApplicationLoadFailure = 'not-found' | 'error';

/** The parts of an application query result that decide what a page with one application shows. */
export interface ApplicationLoadStatus {
  /** Whether the application is there, from this load or an earlier one. */
  hasData: boolean;
  isError: boolean;
  error: unknown;
  fetchStatus: FetchStatus;
}

export interface ApplicationLoadState {
  /**
   * The application is there, from this load or an earlier one. A failed background refetch does
   * not hide it.
   */
  loaded: boolean;
  /** Shows the loading placeholder: no application yet, and no failure shown. */
  skeleton: boolean;
  /**
   * The failure to show while there is no application. Sticky: TanStack Query clears the error and
   * the paused state when a load runs again, so the page keeps the failure it showed before.
   */
  failure: ApplicationLoadFailure | null;
  /** A retry of the failed load is running: the panel stays, and its button is busy. */
  retrying: boolean;
}

/**
 * The state of a page's load of one application. A load that fails, or cannot run (paused,
 * offline), shows its failure until the application is there. `failureShownBefore` is the failure
 * the page showed on its previous render.
 */
export function getApplicationLoadState(
  status: ApplicationLoadStatus,
  failureShownBefore: ApplicationLoadFailure | null,
): ApplicationLoadState {
  if (status.hasData) {
    return { loaded: true, skeleton: false, failure: null, retrying: false };
  }
  const failure = failureNow(status) ?? failureShownBefore;
  return {
    loaded: false,
    skeleton: failure === null,
    failure,
    retrying: failure !== null && status.fetchStatus === 'fetching',
  };
}

function failureNow(
  status: ApplicationLoadStatus,
): ApplicationLoadFailure | null {
  if (status.isError) {
    return describeLoadFailure(status.error);
  }
  // A load that cannot run offline has no error yet, but it will never show the application alone.
  return status.fetchStatus === 'paused' ? 'error' : null;
}
