import { SLOW_WAIT_AFTER_MS } from './config';

/** Waits that have run for `SLOW_WAIT_AFTER_MS` and have not ended yet. */
let slowWaitCount = 0;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

/**
 * Whether a wait has been running for at least `SLOW_WAIT_AFTER_MS`. It turns false when the last
 * such wait ends, for any reason. Read it with `useSyncExternalStore`.
 */
export const serverWakeStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  getSnapshot(): boolean {
    return slowWaitCount > 0;
  },
};

/** Starts one wait in the store. `end` must be called exactly once, when the wait ends. */
export function startSlowWait(): { end: () => void } {
  let slow = false;
  const timer = setTimeout(() => {
    slow = true;
    slowWaitCount += 1;
    emit();
  }, SLOW_WAIT_AFTER_MS);
  return {
    end: () => {
      clearTimeout(timer);
      if (slow) {
        slowWaitCount -= 1;
        emit();
      }
    },
  };
}
