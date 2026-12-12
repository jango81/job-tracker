import { logger } from '@/shared/lib';

type SessionExpiredListener = () => void;

const listeners = new Set<SessionExpiredListener>();

/**
 * Calls `listener` when the refresh is refused and the session is over. Returns the
 * function that removes the listener; call it on unmount so a listener never outlives its owner.
 */
export function onSessionExpired(listener: SessionExpiredListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Tells every listener that the session has expired. Called only from `shared/api`.
 *
 * A listener that throws is logged and skipped: it must not stop the other listeners, and it must
 * not replace the 401 of the request that caused the expiry.
 */
export function notifySessionExpired(): void {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch (error: unknown) {
      // Only the error name: the message and the stack are not needed to find the listener.
      logger.error('session expiry listener failed', {
        errorName: error instanceof Error ? error.name : 'unknown',
      });
    }
  }
}
