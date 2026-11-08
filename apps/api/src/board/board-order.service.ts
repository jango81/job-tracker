import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { Application } from '@/applications/entities/application.entity.js';
import type { ApplicationStatus } from '@/applications/enums/application-status.enum.js';
import type { CardPlacement } from './interfaces/card-placement.interface.js';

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
   * Moves a card to a column and a position, and keeps `board_order` dense (0..n-1) in
   * every column it touches.
   *
   * `requestedPosition` is the final zero-based index of the card in the target column.
   * Only the upper bound is clamped: a position past the end places the card last.
   * Negative or non-integer positions must be rejected by the caller (the request DTO).
   *
   * Moving a card to the position it already has writes nothing. Shifted cards keep their
   * `updated_at`; the moved card gets `updated_at = now()`. Writing `status_history` is
   * the caller's job.
   *
   * @param manager - Entity manager of the running transaction; the caller holds the
   *   board lock of the user.
   * @param userId - Owner of the board; every statement is scoped to this user.
   * @param card - The card as it is stored now: id, column and position.
   * @param targetStatus - The column the card goes to (may equal the current one).
   * @param requestedPosition - Wanted final index in the target column.
   * @returns The final placement of the card.
   */
  async moveCard(
    manager: EntityManager,
    userId: string,
    card: Pick<Application, 'id' | 'status' | 'boardOrder'>,
    targetStatus: ApplicationStatus,
    requestedPosition: number,
  ): Promise<CardPlacement> {
    // Positions are dense, so the next position of a column is its size.
    const size = await this.nextPosition(manager, userId, targetStatus);
    if (card.status === targetStatus) {
      const to = Math.min(requestedPosition, size - 1);
      if (to !== card.boardOrder) {
        await this.moveWithinColumn(manager, userId, card, to);
      }
      return { status: targetStatus, boardOrder: to };
    }
    const to = Math.min(requestedPosition, size);
    await this.moveToColumn(manager, userId, card, targetStatus, to, size);
    return { status: targetStatus, boardOrder: to };
  }

  /**
   * Moves a card inside its column with one `UPDATE`: the cards between the old and the
   * new position shift by one towards the vacated slot and the card takes the new one.
   * The unique position constraint is checked at the end of the statement, so the
   * shift does not collide with itself.
   */
  private async moveWithinColumn(
    manager: EntityManager,
    userId: string,
    card: Pick<Application, 'id' | 'status' | 'boardOrder'>,
    to: number,
  ): Promise<void> {
    const movingDown = to > card.boardOrder;
    await manager
      .createQueryBuilder()
      .update(Application)
      .set({
        boardOrder: () =>
          'CASE WHEN "id" = :id THEN CAST(:to AS integer) ELSE "board_order" + CAST(:delta AS integer) END',
        updatedAt: () =>
          'CASE WHEN "id" = :id THEN now() ELSE "updated_at" END',
      })
      .where('"user_id" = :userId', { userId })
      .andWhere('"status" = :status', { status: card.status })
      .andWhere('"board_order" BETWEEN :low AND :high', {
        low: Math.min(card.boardOrder, to),
        high: Math.max(card.boardOrder, to),
      })
      .setParameters({ id: card.id, to, delta: movingDown ? -1 : 1 })
      .execute();
  }

  /**
   * Moves a card to another column: opens a gap at the target position, puts the card
   * there, then closes the hole it left in the source column. The order matters: the
   * gap must be open before the card arrives (unique positions), and the source gap is
   * closed after the card left it.
   */
  private async moveToColumn(
    manager: EntityManager,
    userId: string,
    card: Pick<Application, 'id' | 'status' | 'boardOrder'>,
    targetStatus: ApplicationStatus,
    to: number,
    targetSize: number,
  ): Promise<void> {
    if (to < targetSize) {
      await this.openGap(manager, userId, targetStatus, to);
    }
    await manager
      .createQueryBuilder()
      .update(Application)
      .set({
        status: targetStatus,
        boardOrder: to,
        updatedAt: () => 'now()',
      })
      .where('"id" = :id', { id: card.id })
      .andWhere('"user_id" = :userId', { userId })
      .execute();
    await this.closeGap(manager, userId, card.status, card.boardOrder);
  }

  /**
   * Opens a gap in a column: every card at or below `position` moves down by one.
   * `updated_at` is kept, as in `closeGap`.
   */
  private async openGap(
    manager: EntityManager,
    userId: string,
    status: ApplicationStatus,
    position: number,
  ): Promise<void> {
    await manager
      .createQueryBuilder()
      .update(Application)
      .set({
        boardOrder: () => '"board_order" + 1',
        updatedAt: () => '"updated_at"',
      })
      .where('"user_id" = :userId', { userId })
      .andWhere('"status" = :status', { status })
      .andWhere('"board_order" >= :position', { position })
      .execute();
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
