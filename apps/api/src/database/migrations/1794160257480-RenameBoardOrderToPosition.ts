import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Renames `applications.board_order` to `position`, so the column carries the same
 * name as the concept it stores (the zero-based position of a card in its column).
 * The unique constraint and the check constraint that name the column are renamed
 * with it. `RENAME COLUMN` and `RENAME CONSTRAINT` only change catalog entries: no
 * data is rewritten. Renaming the unique constraint also renames its backing index,
 * and the constraint stays `DEFERRABLE INITIALLY IMMEDIATE`. PostgreSQL rewrites the
 * stored check expression to the new column name on its own.
 */
export class RenameBoardOrderToPosition1794160257480 implements MigrationInterface {
  name = 'RenameBoardOrderToPosition1794160257480';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "applications" RENAME COLUMN "board_order" TO "position"`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" RENAME CONSTRAINT "UQ_applications_user_status_board_order" TO "UQ_applications_user_status_position"`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" RENAME CONSTRAINT "CHK_applications_board_order_non_negative" TO "CHK_applications_position_non_negative"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "applications" RENAME CONSTRAINT "CHK_applications_position_non_negative" TO "CHK_applications_board_order_non_negative"`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" RENAME CONSTRAINT "UQ_applications_user_status_position" TO "UQ_applications_user_status_board_order"`,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" RENAME COLUMN "position" TO "board_order"`,
    );
  }
}
