import { toErrorLogContext } from '@/shared/api';
import { logger } from '@/shared/lib';

/** The errors that reach React's root handlers without a route boundary. */
export type ReactErrorKind = 'uncaught' | 'recoverable';

/**
 * Logs a React error with the safe fields only. React would otherwise write the raw error object
 * (its config can hold the bearer token) and the component stack to the console.
 */
export function reportReactError(kind: ReactErrorKind, error: unknown): void {
  logger.error('react error', { kind, ...toErrorLogContext(error) });
}

/**
 * The error handlers of the app root, passed to `createRoot` in `render-app.tsx`.
 *
 * A caught render error is not logged here: the root error boundary (`RouteErrorPage`) logs it
 * once as `route error`, and it also sees failed chunk loads that React never reports as caught.
 * Any error boundary added below the router must log its own errors, because this handler will not see them.
 * `onCaughtError` only replaces React's default console output, which would write the raw error.
 */
export const reactRootErrorHandlers = {
  onCaughtError: (_error: unknown): void => {
    // Logged by RouteErrorPage, not here. An error boundary added below the router must log for itself.
  },
  onUncaughtError: (error: unknown): void => {
    reportReactError('uncaught', error);
  },
  onRecoverableError: (error: unknown): void => {
    reportReactError('recoverable', error);
  },
};
