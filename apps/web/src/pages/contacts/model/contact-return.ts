/**
 * The location state of a contact link picked from the list in one-pane mode (below 1249px). It
 * marks that the history entry before the detail is the list, so the detail's back control can pop
 * that entry instead of pushing a new one. Picks in two-pane mode carry no state (the list is not a
 * screen of its own there).
 */
export const LIST_ORIGIN_STATE = { fromList: true } as const;

/** Whether a location was reached by picking a row of the list (see `LIST_ORIGIN_STATE`). */
export function cameFromList(state: unknown): boolean {
  return (
    typeof state === 'object' &&
    state !== null &&
    'fromList' in state &&
    state.fromList === true
  );
}
