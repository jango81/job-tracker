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

/** Tells every listener that the session has expired. Called only from `shared/api`. */
export function notifySessionExpired(): void {
  for (const listener of [...listeners]) {
    listener();
  }
}
