import type { FetchStatus } from '@tanstack/react-query';

/** The parts of the history query result that decide what its card shows while it loads. */
export interface HistoryQueryStatus {
  isError: boolean;
  /** How many times a load failed. It stays set when a retry starts, unlike `isError`. */
  errorUpdateCount: number;
  fetchStatus: FetchStatus;
}

export interface HistoryLoadFlags {
  /**
   * A load failed and has not succeeded since, or cannot run (paused, offline). It stays true while a
   * retry runs, so the card keeps its Try again button until the history arrives.
   */
  failed: boolean;
  /** A retry of a failed load is running. */
  retrying: boolean;
}

/**
 * The failure flags of the status history card. TanStack Query clears `isError` when a retry starts,
 * so the failure is read from `errorUpdateCount` and the paused state, as the board does.
 */
export function getHistoryLoadFlags(
  status: HistoryQueryStatus,
): HistoryLoadFlags {
  const failed =
    status.isError ||
    status.errorUpdateCount > 0 ||
    status.fetchStatus === 'paused';
  return {
    failed,
    retrying: failed && status.fetchStatus === 'fetching',
  };
}
