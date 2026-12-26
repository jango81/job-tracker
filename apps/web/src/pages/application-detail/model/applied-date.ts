import type { StatusChange } from '@/entities/application';
import { formatShortDate } from '@/shared/lib';

/** What the header can show of the date the application was first applied. */
export type AppliedDate =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'none' }
  | { kind: 'date'; label: string };

/**
 * The "Applied {date}" of the header: the first history entry into `applied`, in local time. A
 * creation in Applied counts, and a later return to Applied does not move the date. `items` is the
 * history, oldest first, or `undefined` before it loads; `failed` tells that its load failed.
 * Cached items are still used when a later refetch fails.
 */
export function getAppliedDate(
  items: readonly StatusChange[] | undefined,
  failed: boolean,
): AppliedDate {
  if (items === undefined) {
    return failed ? { kind: 'unavailable' } : { kind: 'loading' };
  }
  const first = items.find((item) => item.toStatus === 'applied');
  if (first === undefined) {
    return { kind: 'none' };
  }
  return {
    kind: 'date',
    label: formatShortDate(new Date(first.changedAt)),
  };
}
