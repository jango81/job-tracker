import { z } from 'zod';
import { APPLICATION_STATUSES } from '../config/application-status';
import { logoUrlSchema } from './logo-url.schema';

/**
 * Mirrors `apps/api/src/board/dto/board-card.dto.ts`. Unknown keys are stripped. `nextStepAt`
 * stays a string: a Date object would defeat the structural sharing of the query cache.
 */
export const boardCardSchema = z.object({
  id: z.uuid(),
  company: z.string(),
  role: z.string(),
  nextStepAt: z.iso.datetime({ offset: true }).nullable(),
  nextStepLabel: z.string().nullable(),
  contactCount: z.number().int(),
  logoUrl: logoUrlSchema,
});

/** Mirrors `apps/api/src/board/dto/board-column.dto.ts`. */
export const boardColumnSchema = z.object({
  status: z.enum(APPLICATION_STATUSES),
  cards: z.array(boardCardSchema),
});

/** Mirrors `apps/api/src/board/dto/board-response.dto.ts`. */
export const boardSchema = z.object({
  columns: z.array(boardColumnSchema),
});

export type BoardCard = z.infer<typeof boardCardSchema>;
export type BoardColumn = z.infer<typeof boardColumnSchema>;
export type Board = z.infer<typeof boardSchema>;
