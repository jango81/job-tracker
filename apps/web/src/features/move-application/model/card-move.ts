import type { ApplicationStatus } from '@/entities/application';

/** Where a card goes on the full board: its stage and its final zero-based index in that stage. */
export interface CardMove {
  status: ApplicationStatus;
  position: number;
}

/**
 * The position that puts a card at the end of its stage, whatever the stage holds. The API clamps a
 * position past the end to the end, and this is the largest position its DTO accepts
 * (`MAX_BOARD_POSITION` in `apps/api/src/applications/applications.constants.ts`).
 */
export const END_OF_STAGE_POSITION = 2_147_483_647;
