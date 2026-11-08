import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { Application } from '@/applications/entities/application.entity.js';
import type { ApplicationStatus } from '@/applications/enums/application-status.enum.js';

/** Raw row of the next position query. */
interface NextPositionRow {
  next: number;
}

/**
 * Positions of cards inside a board column (`board_order`, dense from 0). Every method
 * runs inside the caller's transaction, after `UsersService.lockForBoardChange`, so
 * concurrent board writes of one user never see the same positions.
 */
@Injectable()
export class BoardOrderService {
  /**
   * Returns the position after the last card of a column: `0` for an empty column.
   *
   * @param manager - Entity manager of the running transaction; the caller holds the
   *   board lock of the user.
   * @param userId - Owner of the board.
   * @param status - The column.
   * @returns The `board_order` for a card appended to the column.
   */
  async nextPosition(
    manager: EntityManager,
    userId: string,
    status: ApplicationStatus,
  ): Promise<number> {
    const row = await manager
      .createQueryBuilder(Application, 'application')
      .select('COALESCE(MAX(application.boardOrder) + 1, 0)', 'next')
      .where('application.userId = :userId', { userId })
      .andWhere('application.status = :status', { status })
      .getRawOne<NextPositionRow>();
    // An aggregate without GROUP BY always returns one row; `0` only satisfies types.
    return row?.next ?? 0;
  }

  /**
   * Closes the hole left by a removed card: every card of the user's column below the
   * removed position moves up by one, so positions stay dense (0..n-1).
   *
   * One multi-row `UPDATE` is enough: the unique position constraint is deferrable
   * (`INITIALLY IMMEDIATE`), so PostgreSQL checks it at the end of the statement, not
   * per row, and the shift never collides with itself. `updated_at` is kept as it is:
   * a card moved up by another card's removal was not edited.
   *
   * @param manager - Entity manager of the running transaction; the caller holds the
   *   board lock of the user.
   * @param userId - Owner of the board; only this user's cards are renumbered.
   * @param status - The column the card was removed from.
   * @param removedPosition - `board_order` of the removed card.
   */
  async closeGap(
    manager: EntityManager,
    userId: string,
    status: ApplicationStatus,
    removedPosition: number,
  ): Promise<void> {
    await manager
      .createQueryBuilder()
      .update(Application)
      .set({
        boardOrder: () => '"board_order" - 1',
        updatedAt: () => '"updated_at"',
      })
      .where('"user_id" = :userId', { userId })
      .andWhere('"status" = :status', { status })
      .andWhere('"board_order" > :removedPosition', { removedPosition })
      .execute();
  }
}
