import { describe, expect, it } from 'vitest';
import { getBoardLoadState, type BoardLoadStatus } from './board-load-state';

// A first load that is running, with nothing failed yet.
const FIRST_LOAD: BoardLoadStatus = {
  hasData: false,
  isError: false,
  errorUpdateCount: 0,
  fetchStatus: 'fetching',
};

describe('getBoardLoadState', () => {
  it('shows the skeleton while the first load runs', () => {
    expect(getBoardLoadState(FIRST_LOAD, false)).toStrictEqual({
      skeleton: true,
      loadFailed: false,
      retrying: false,
      failureShown: false,
    });
  });

  it('shows the error when the first load failed', () => {
    expect(
      getBoardLoadState(
        {
          ...FIRST_LOAD,
          isError: true,
          errorUpdateCount: 1,
          fetchStatus: 'idle',
        },
        false,
      ),
    ).toStrictEqual({
      skeleton: false,
      loadFailed: true,
      retrying: false,
      failureShown: true,
    });
  });

  it('keeps the error while a retry runs, and marks the retry as running', () => {
    // TanStack Query clears `isError` when a refetch without data starts; the count stays.
    expect(
      getBoardLoadState(
        { ...FIRST_LOAD, errorUpdateCount: 1, fetchStatus: 'fetching' },
        false,
      ),
    ).toStrictEqual({
      skeleton: false,
      loadFailed: true,
      retrying: true,
      failureShown: true,
    });
  });

  it('shows the error, not an endless skeleton, while the load is paused offline', () => {
    expect(
      getBoardLoadState({ ...FIRST_LOAD, fetchStatus: 'paused' }, false),
    ).toStrictEqual({
      skeleton: false,
      loadFailed: true,
      retrying: false,
      failureShown: true,
    });
  });

  it('keeps the error when the connection returns and the load runs again, with no error recorded', () => {
    // A load that started offline has no error count: only the failure shown before keeps the panel.
    expect(getBoardLoadState(FIRST_LOAD, true)).toStrictEqual({
      skeleton: false,
      loadFailed: true,
      retrying: true,
      failureShown: true,
    });
  });

  it('never shows the error or the skeleton once the board has data', () => {
    expect(
      getBoardLoadState(
        {
          hasData: true,
          isError: true,
          errorUpdateCount: 2,
          fetchStatus: 'idle',
        },
        true,
      ),
    ).toStrictEqual({
      skeleton: false,
      loadFailed: false,
      retrying: false,
      failureShown: false,
    });
    expect(
      getBoardLoadState(
        {
          hasData: true,
          isError: false,
          errorUpdateCount: 0,
          fetchStatus: 'fetching',
        },
        false,
      ),
    ).toStrictEqual({
      skeleton: false,
      loadFailed: false,
      retrying: false,
      failureShown: false,
    });
  });
});
