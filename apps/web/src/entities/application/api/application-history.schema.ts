import { z } from 'zod';
import { APPLICATION_STATUSES } from '../config/application-status';

/**
 * Mirrors `apps/api/src/applications/dto/status-history-entry-response.dto.ts`. `fromStatus` is `null`
 * only for the first entry, written when the application was created. Unknown keys are stripped.
 */
export const statusChangeSchema = z.object({
  id: z.uuid(),
  fromStatus: z.enum(APPLICATION_STATUSES).nullable(),
  toStatus: z.enum(APPLICATION_STATUSES),
  changedAt: z.iso.datetime({ offset: true }),
});

/** Mirrors `apps/api/src/applications/dto/status-history-response.dto.ts`: oldest first, not paginated. */
export const applicationHistorySchema = z.object({
  items: z.array(statusChangeSchema),
});

export type StatusChange = z.infer<typeof statusChangeSchema>;
export type ApplicationHistory = z.infer<typeof applicationHistorySchema>;
