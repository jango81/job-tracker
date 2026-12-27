import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds `sessions.previous_refresh_token_hash`: the hash of the token a session was last
 * rotated from, so logout can end the session with the token a client held just before
 * a rotation. The column is nullable with no default, so existing sessions keep `null`
 * until their first rotation. The index is plain and non-unique, because the value is
 * only a lookup key for logout.
 */
export class AddSessionPreviousRefreshTokenHash1798412472160 implements MigrationInterface {
  name = 'AddSessionPreviousRefreshTokenHash1798412472160';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sessions" ADD "previous_refresh_token_hash" character(64)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_sessions_previous_refresh_token_hash" ON "sessions" ("previous_refresh_token_hash")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_sessions_previous_refresh_token_hash"`,
    );
    await queryRunner.query(
      `ALTER TABLE "sessions" DROP COLUMN "previous_refresh_token_hash"`,
    );
  }
}
