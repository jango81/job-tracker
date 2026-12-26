import { describe, expect, it } from 'vitest';
import { getHistoryLoadFlags } from './history-load-flags';

describe('getHistoryLoadFlags', () => {
  it('shows neither a failure nor a retry while the first load runs', () => {
    expect(
      getHistoryLoadFlags({
        isError: false,
        errorUpdateCount: 0,
        fetchStatus: 'fetching',
      }),
    ).toEqual({ failed: false, retrying: false });
  });

  it('shows a failure once a load has failed', () => {
    expect(
      getHistoryLoadFlags({
        isError: true,
        errorUpdateCount: 1,
        fetchStatus: 'idle',
      }),
    ).toEqual({ failed: true, retrying: false });
  });

  it('keeps the failure while the retry runs, when the error has been cleared', () => {
    expect(
      getHistoryLoadFlags({
        isError: false,
        errorUpdateCount: 1,
        fetchStatus: 'fetching',
      }),
    ).toEqual({ failed: true, retrying: true });
  });

  it('shows a failure for a load that cannot run, such as offline', () => {
    expect(
      getHistoryLoadFlags({
        isError: false,
        errorUpdateCount: 0,
        fetchStatus: 'paused',
      }),
    ).toEqual({ failed: true, retrying: false });
  });
});
