import type { FetchStatus } from '@tanstack/react-query';

/** The parts of the history query result that decide what its card shows while it loads. */
export interface HistoryQueryStatus {
  /** Whether the history has data, from this load or an earlier one. */
  hasData: boolean;
  /** Set by the last failed load. TanStack Query clears it when a new load starts without data. */
  isError: boolean;
  fetchStatus: FetchStatus;
}

export interface HistoryLoadFlags {
  /** A load failed, or cannot run (paused, offline), and the history has no data yet. */
  failed: boolean;
  /** A retry of the failed load is running: the card keeps its Try again button, busy. */
  retrying: boolean;
  /** The value the page keeps for the next render: the failure is sticky until the history has data. */
  failureShown: boolean;
}

/**
 * What the status history card shows while the history has no data. A failure is sticky: it is shown
 * until the history has data, including while a retry runs and after a pause, when the query has no
 * error yet. `failureShownBefore` is the failure the page showed on its previous render, which is
 * what keeps it through a retry. A fresh visit starts with the placeholder: the error of an earlier
 * visit is cleared when the new load starts (see the page test for a reopened page).
 */
export function getHistoryLoadFlags(
  status: HistoryQueryStatus,
  failureShownBefore: boolean,
): HistoryLoadFlags {
  if (status.hasData) {
    return { failed: false, retrying: false, failureShown: false };
  }
  const failedNow = status.fetchStatus === 'paused' || status.isError;
  const failed = failureShownBefore || failedNow;
  return {
    failed,
    retrying: failed && status.fetchStatus === 'fetching',
    failureShown: failed,
  };
}
