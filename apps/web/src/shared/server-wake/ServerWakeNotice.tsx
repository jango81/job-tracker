import { useSyncExternalStore } from 'react';
import { serverWakeStore } from './slow-wait';
import styles from './ServerWakeNotice.module.css';

const NOTICE_TEXT =
  'The server may be waking up after a quiet period. This can take up to a minute.';

/**
 * Explains a slow wait for the API (see `waitForServer`). The live region exists before its text
 * does, so screen readers announce the text when it appears. With the build flag off nothing is
 * rendered.
 */
export function ServerWakeNotice() {
  // Inline, so the build folds the flag and drops the notice from the bundle when it is off.
  if (import.meta.env.VITE_API_COLD_START !== 'true') {
    return null;
  }
  return <SlowWakeRegion />;
}

function SlowWakeRegion() {
  const slow = useSyncExternalStore(
    serverWakeStore.subscribe,
    serverWakeStore.getSnapshot,
  );
  return (
    <div className={styles.region} role="status">
      {slow ? <p className={styles.message}>{NOTICE_TEXT}</p> : null}
    </div>
  );
}
