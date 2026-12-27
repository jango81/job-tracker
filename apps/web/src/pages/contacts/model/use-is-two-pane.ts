import { useMediaQuery } from '@/shared/lib';

/**
 * The two-pane breakpoint of the contacts page: from this width the table and the detail panel sit
 * side by side. Below it the detail is a screen of its own. The table CSS repeats this value as
 * 1248px (`max-width`), so the two agree. It is not the 768px desktop breakpoint of the app shell:
 * at tablet widths the sidebar and a 340px panel left the table too little room.
 */
export const TWO_PANE_QUERY = '(min-width: 1249px)';

/** Whether the contacts page shows the table and the detail side by side; it follows resizes. */
export function useIsTwoPane(): boolean {
  return useMediaQuery(TWO_PANE_QUERY);
}
