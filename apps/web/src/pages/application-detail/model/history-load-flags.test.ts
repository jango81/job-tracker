import { describe, expect, it } from 'vitest';
import { getHistoryLoadFlags } from './history-load-flags';

const NO_DATA = { hasData: false } as const;

describe('getHistoryLoadFlags', () => {
  it('shows neither a failure nor a retry while the first load runs', () => {
    expect(
      getHistoryLoadFlags(
        { ...NO_DATA, isError: false, fetchStatus: 'fetching' },
        false,
      ),
    ).toEqual({ failed: false, retrying: false, failureShown: false });
  });

  it('shows a failure once a load has failed', () => {
    expect(
      getHistoryLoadFlags(
        { ...NO_DATA, isError: true, fetchStatus: 'idle' },
        false,
      ),
    ).toEqual({ failed: true, retrying: false, failureShown: true });
  });

  it('shows a failure for a load that cannot run, such as offline', () => {
    expect(
      getHistoryLoadFlags(
        { ...NO_DATA, isError: false, fetchStatus: 'paused' },
        false,
      ),
    ).toEqual({ failed: true, retrying: false, failureShown: true });
  });

  it('keeps the failure and shows a retry while a remembered failure runs again', () => {
    expect(
      getHistoryLoadFlags(
        { ...NO_DATA, isError: false, fetchStatus: 'fetching' },
        true,
      ),
    ).toEqual({ failed: true, retrying: true, failureShown: true });
  });

  it('keeps the failure after a paused load, when it runs again with no error yet', () => {
    // Offline first, then back online: the load runs again before it fails or succeeds.
    const paused = getHistoryLoadFlags(
      { ...NO_DATA, isError: false, fetchStatus: 'paused' },
      false,
    );
    expect(
      getHistoryLoadFlags(
        { ...NO_DATA, isError: false, fetchStatus: 'fetching' },
        paused.failureShown,
      ),
    ).toEqual({ failed: true, retrying: true, failureShown: true });
  });

  it('shows the placeholder, not the old error, on a fresh visit that starts a load', () => {
    // A cached error from an earlier visit: isError stays set while the new load starts.
    expect(
      getHistoryLoadFlags(
        { ...NO_DATA, isError: true, fetchStatus: 'fetching' },
        false,
      ),
    ).toEqual({ failed: false, retrying: false, failureShown: false });
  });

  it('forgets the failure once the history has data', () => {
    expect(
      getHistoryLoadFlags(
        { hasData: true, isError: false, fetchStatus: 'idle' },
        true,
      ),
    ).toEqual({ failed: false, retrying: false, failureShown: false });
  });
});
