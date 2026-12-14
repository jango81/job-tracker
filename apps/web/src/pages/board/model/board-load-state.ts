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
  /** Shows the skeleton: no data yet, and no failure has been shown yet. */
  skeleton: boolean;
  /** Shows the error with its retry. Sticky: once shown, it stays until the board has data. */
  loadFailed: boolean;
  /** A retry of a failed load is running: the error stays on screen, with its button busy. */
  retrying: boolean;
  /**
   * Whether the failure has been shown. The page keeps it as state and passes it back on the next
   * render, so a load that goes offline, comes back and reloads does not fall back to the skeleton.
   */
  failureShown: boolean;
}

/**
 * The state of the first board load. A failure is shown as soon as the load fails, cannot run
 * (paused, offline) or fails again, and it stays shown until the board has data. TanStack Query
 * clears the error and the paused state when a load runs again, so the page must remember that it
 * showed a failure. `failureShownBefore` is what the page remembered from its previous render.
 */
export function getBoardLoadState(
  status: BoardLoadStatus,
  failureShownBefore: boolean,
): BoardLoadState {
  if (status.hasData) {
    return {
      skeleton: false,
      loadFailed: false,
      retrying: false,
      failureShown: false,
    };
  }
  const failed =
    failureShownBefore ||
    status.isError ||
    status.errorUpdateCount > 0 ||
    status.fetchStatus === 'paused';
  return {
    skeleton: !failed,
    loadFailed: failed,
    retrying: failed && status.fetchStatus === 'fetching',
    failureShown: failed,
  };
}
