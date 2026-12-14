import type { FetchStatus } from '@tanstack/react-query';

/** The parts of a board query result that decide what the page shows while it loads. */
export interface BoardLoadStatus {
  /** Whether the board has data, from this load or an earlier one. */
  hasData: boolean;
  isError: boolean;
  /** How many times a load failed. It stays set when a retry starts, unlike `isError`. */
  errorUpdateCount: number;
  fetchStatus: FetchStatus;
}

export interface BoardLoadState {
  /** Shows the skeleton: no data yet, and no failure either. */
  skeleton: boolean;
  /** Shows the error with its retry: no data, and a load failed or cannot run offline. */
  loadFailed: boolean;
  /** A retry of a failed load is running: the error stays on screen, with its button busy. */
  retrying: boolean;
}

/**
 * The state of the first board load. A failed load stays a failure while its retry runs, because
 * TanStack Query clears the error when a refetch starts without data. A load that is paused is
 * offline: it counts as failed, so the page does not show a skeleton that never ends.
 */
export function getBoardLoadState(status: BoardLoadStatus): BoardLoadState {
  const loadFailed =
    !status.hasData &&
    (status.isError ||
      status.errorUpdateCount > 0 ||
      status.fetchStatus === 'paused');
  return {
    skeleton: !status.hasData && !loadFailed,
    loadFailed,
    retrying: loadFailed && status.fetchStatus === 'fetching',
  };
}
