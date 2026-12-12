import { logger } from '@/shared/lib';

/**
 * Runs `task` while holding the exclusive Web Lock `name`, so the same task in other tabs of this
 * origin waits until it settles. Without the Web Locks API (an old browser, a non-secure context,
 * jsdom) the task runs at once, without a lock.
 *
 * If the lock manager refuses the request before the task started (for example a `SecurityError`
 * in an opaque origin), the task also runs without a lock, with a warning: a missing lock only
 * brings back the cross-tab race, while not running the task would fail the caller every time.
 * An aborted wait (`AbortError`) is rethrown instead: running the task then would skip exactly the
 * tab that the caller chose to wait for.
 */
export async function withCrossTabLock<T>(
  name: string,
  task: () => Promise<T>,
): Promise<T> {
  const locks = lockManager();
  if (locks === undefined) {
    return task();
  }
  let started = false;
  try {
    return await locks.request(name, () => {
      started = true;
      return task();
    });
  } catch (error: unknown) {
    if (started || isAbortError(error)) {
      throw error;
    }
    logger.warn('cross-tab lock unavailable, running without it', {
      lockName: name,
      reason: error instanceof DOMException ? error.name : 'unknown',
    });
    return task();
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

/** Read at call time, so a test can install or remove `navigator.locks`. */
function lockManager(): LockManager | undefined {
  if (typeof navigator === 'undefined') {
    return undefined;
  }
  // `lib.dom` types `navigator.locks` as always present, but browsers leave it out in a
  // non-secure context and jsdom does not implement it.
  const locks = (navigator as { locks?: LockManager }).locks;
  return locks ?? undefined;
}
