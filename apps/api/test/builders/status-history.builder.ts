import { StatusHistoryEntry } from '@/applications/entities/status-history-entry.entity.js';
import { ApplicationStatus } from '@/applications/enums/application-status.enum.js';
import { APPLICATION_ID } from './application.builder.js';

/** Id of the default test history entry. */
export const STATUS_HISTORY_ENTRY_ID = '9b7e1d4c-3a5f-4c2b-8e6d-1f0a2b3c4d5e';

/** Time of the default test history entry. */
export const STATUS_HISTORY_CHANGED_AT = new Date('2026-02-02T09:30:00.000Z');

/**
 * Builds a stored status history entry of the default test application: the move from
 * `wishlist` to `applied`.
 *
 * @param overrides - Fields that matter to the test.
 */
export function buildStatusHistoryEntry(
  overrides: Partial<StatusHistoryEntry> = {},
): StatusHistoryEntry {
  return Object.assign(new StatusHistoryEntry(), {
    id: STATUS_HISTORY_ENTRY_ID,
    applicationId: APPLICATION_ID,
    fromStatus: ApplicationStatus.WISHLIST,
    toStatus: ApplicationStatus.APPLIED,
    changedAt: STATUS_HISTORY_CHANGED_AT,
    ...overrides,
  });
}
